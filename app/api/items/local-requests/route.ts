// filepath: app/api/items/local-requests/route.ts
import { NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import { getAuthScope } from '@/lib/auth-scope';
import { sql } from '@/lib/db';
import { createItem, linkLocalItemToD365 } from '@/lib/services/item-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const scope = await getAuthScope();
    if (!scope.isAdmin && scope.isUnassigned) {
      return NextResponse.json({ success: true, data: { requests: [], localItems: [] } });
    }

    const [reqRows, itemRows] = await Promise.all([
      sql.query(
        `SELECT r.*, w.name as warehouse_name, u.full_name as requested_by_name
         FROM local_item_requests r
         LEFT JOIN warehouses w ON r.warehouse_id = w.id
         LEFT JOIN users u ON r.requested_by_id = u.id
         ORDER BY r.created_at DESC;`
      ).catch(() => []),
      sql.query(
        `SELECT id, code, name, unit, description, batch_number, subkit, module, created_at
         FROM items
         WHERE is_local_item = TRUE AND deleted_at IS NULL
         ORDER BY created_at DESC;`
      ).catch(() => []),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        requests: reqRows || [],
        localItems: itemRows || [],
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const name = String(body.name || '').trim();
    const unit = String(body.unit || 'ea').trim();
    const description = String(body.description || '').trim();
    const packageCode = String(body.packageCode || '').trim();

    if (!name) {
      return NextResponse.json({ success: false, message: 'Item name is required.' }, { status: 400 });
    }

    const id = `locreq-${Date.now()}`;
    const tempCode = `LOC-${Date.now().toString().slice(-6)}`;

    await sql.query(
      `INSERT INTO local_item_requests (id, temp_code, name, unit, description, package_code, warehouse_id, requested_by_id, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Pending');`,
      [
        id,
        tempCode,
        name,
        unit,
        description || null,
        packageCode || null,
        session.user.assignedWarehouseId || null,
        session.user.id,
      ]
    );

    return NextResponse.json(
      {
        success: true,
        message: `Local item request submitted (${tempCode}) for Manager approval.`,
        data: { id, tempCode, name, unit, status: 'Pending' },
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getCurrentSession();
    if (!session || (session.user.role !== 'admin' && session.user.role !== 'manager')) {
      return NextResponse.json(
        { success: false, message: 'Forbidden: Manager or Admin access required.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { action, requestId, localItemId, d365Code, rejectionReason } = body;

    if (action === 'link_d365') {
      if (session.user.role !== 'admin') {
        return NextResponse.json({ success: false, message: 'Super Admin only can link to D365.' }, { status: 403 });
      }
      const res = await linkLocalItemToD365(localItemId, d365Code);
      return NextResponse.json({
        success: true,
        message: `Linked local item to official D365 code ${res.linkedCode}.`,
        data: res,
      });
    }

    if (!requestId) {
      return NextResponse.json({ success: false, message: 'requestId is required.' }, { status: 400 });
    }

    const reqRows = await sql.query(`SELECT * FROM local_item_requests WHERE id = $1 LIMIT 1;`, [requestId]);
    if (!reqRows || reqRows.length === 0) {
      return NextResponse.json({ success: false, message: 'Local item request not found.' }, { status: 404 });
    }
    const reqItem = reqRows[0];

    // Golden Rule: Cannot approve your own work
    if (reqItem.requested_by_id && reqItem.requested_by_id === session.user.id) {
      return NextResponse.json(
        { success: false, message: 'You cannot approve or reject a local item request you submitted yourself.' },
        { status: 403 }
      );
    }

    if (action === 'approve') {
      await createItem({
        code: reqItem.temp_code,
        name: reqItem.name,
        category: 'Medical Supplies',
        unit: reqItem.unit || 'ea',
        description: reqItem.description || `${reqItem.name} (Local Item)`,
        warehouseId: reqItem.warehouse_id || undefined,
        isLocalItem: true,
        stockQuantity: 0,
      });

      await sql.query(
        `UPDATE local_item_requests SET status = 'Approved', approved_by_id = $2, updated_at = NOW() WHERE id = $1;`,
        [requestId, session.user.id]
      );

      return NextResponse.json({
        success: true,
        message: `Approved local item ${reqItem.temp_code} (${reqItem.name}) and added to catalog.`,
      });
    }

    if (action === 'reject') {
      if (!rejectionReason || !String(rejectionReason).trim()) {
        return NextResponse.json({ success: false, message: 'Rejection reason is required.' }, { status: 400 });
      }
      await sql.query(
        `UPDATE local_item_requests SET status = 'Rejected', approved_by_id = $2, rejection_reason = $3, updated_at = NOW() WHERE id = $1;`,
        [requestId, session.user.id, String(rejectionReason).trim()]
      );
      return NextResponse.json({ success: true, message: 'Local item request rejected.' });
    }

    return NextResponse.json({ success: false, message: 'Invalid action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 400 });
  }
}
