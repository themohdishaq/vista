// filepath: app/api/shipments/route.ts
import { NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import { getAuthScope } from '@/lib/auth-scope';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const scope = await getAuthScope();
    if (!scope.isAdmin && scope.isUnassigned) {
      return NextResponse.json({ success: true, data: [], unassigned: true });
    }

    let shipmentsQuery = `
      SELECT s.*, w.name as warehouse_name,
        uc.full_name as created_by_name,
        ua.full_name as approved_by_name
      FROM shipments s
      LEFT JOIN warehouses w ON s.warehouse_id = w.id
      LEFT JOIN users uc ON s.created_by_id = uc.id
      LEFT JOIN users ua ON s.approved_by_id = ua.id
    `;
    const params: any[] = [];
    if (!scope.isAdmin && scope.warehouseId) {
      shipmentsQuery += ` WHERE s.warehouse_id = $1`;
      params.push(scope.warehouseId);
    }
    shipmentsQuery += ` ORDER BY s.created_at DESC;`;

    const [shipments, pallets] = await Promise.all([
      sql.query(shipmentsQuery, params).catch(() => []),
      sql.query(`SELECT * FROM shipment_pallets ORDER BY pallet_number ASC;`).catch(() => []),
    ]);

    const palletsByShipment = new Map<string, any[]>();
    for (const p of pallets || []) {
      const list = palletsByShipment.get(p.shipment_id) || [];
      list.push(p);
      palletsByShipment.set(p.shipment_id, list);
    }

    const enriched = (shipments || []).map((s: any) => ({
      ...s,
      pallets: palletsByShipment.get(s.id) || [],
    }));

    return NextResponse.json({ success: true, data: enriched });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const scope = await getAuthScope();
    const session = await getCurrentSession();
    if (!session || (session.user.role !== 'admin' && session.user.role !== 'manager')) {
      return NextResponse.json(
        { success: false, message: 'Forbidden: Manager or Admin access required.' },
        { status: 403 }
      );
    }
    if (!scope.isAdmin && scope.isUnassigned) {
      return NextResponse.json(
        { success: false, message: 'No warehouse assigned to your account.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const reference = String(body.reference || '').trim();
    if (!reference) {
      return NextResponse.json({ success: false, message: 'Shipment reference is required.' }, { status: 400 });
    }

    const warehouseId = !scope.isAdmin && scope.warehouseId
      ? scope.warehouseId
      : body.warehouseId || scope.warehouseId || session.user.assignedWarehouseId || null;

    const pallets: Array<{
      palletNumber: string;
      masterPalletNumber?: string;
      lengthM: number;
      widthM: number;
      heightM: number;
      weightKg: number;
      dgConfirmed?: boolean;
    }> = Array.isArray(body.pallets) ? body.pallets : [];

    // Procedure A4 / M6: Flag impossible pallet/box dimensions (> 5 metres)
    for (const p of pallets) {
      const l = Number(p.lengthM) || 0;
      const w = Number(p.widthM) || 0;
      const h = Number(p.heightM) || 0;
      if (l > 5 || w > 5 || h > 5) {
        return NextResponse.json(
          {
            success: false,
            message: `Invalid pallet dimension on Pallet ${p.palletNumber}: side exceeds 5 metres (${l}x${w}x${h}m).`,
          },
          { status: 400 }
        );
      }
    }

    const totalWeightKg = pallets.reduce((sum, p) => sum + (Number(p.weightKg) || 0), 0);
    const totalVolumeCbm = pallets.reduce(
      (sum, p) => sum + (Number(p.lengthM) || 0) * (Number(p.widthM) || 0) * (Number(p.heightM) || 0),
      0
    );

    const shipmentId = `shp-${Date.now()}`;
    await sql.query(
      `INSERT INTO shipments (
        id, reference, appeal, mode, consignee, shipper, warehouse_id,
        etd, eta, awb_number, total_weight_kg, total_volume_cbm, total_value,
        status, created_by_id, created_at, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11, $12, $13,
        'Draft', $14, NOW(), NOW()
      );`,
      [
        shipmentId,
        reference,
        body.appeal || null,
        body.mode || 'Air',
        body.consignee || null,
        body.shipper || null,
        warehouseId,
        body.etd || null,
        body.eta || null,
        body.awbNumber || null,
        totalWeightKg,
        Number(totalVolumeCbm.toFixed(3)),
        Number(body.totalValue) || 0,
        session.user.id,
      ]
    );

    for (let i = 0; i < pallets.length; i++) {
      const p = pallets[i];
      const vol = (Number(p.lengthM) || 0) * (Number(p.widthM) || 0) * (Number(p.heightM) || 0);
      await sql.query(
        `INSERT INTO shipment_pallets (
          id, shipment_id, pallet_number, master_pallet_number,
          length_m, width_m, height_m, weight_kg, volume_cbm, dg_confirmed
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10);`,
        [
          `plt-${Date.now()}-${i}`,
          shipmentId,
          p.palletNumber || `PLT-${i + 1}`,
          p.masterPalletNumber || null,
          Number(p.lengthM) || 1.2,
          Number(p.widthM) || 1.0,
          Number(p.heightM) || 1.0,
          Number(p.weightKg) || 0,
          Number(vol.toFixed(3)),
          Boolean(p.dgConfirmed),
        ]
      );
    }

    try {
      await sql.query(
        `INSERT INTO system_audit_logs (id, user_id, action, entity_type, entity_id, details, created_at)
         VALUES ($1, $2, 'CREATE_SHIPMENT', 'Shipment', $3, $4, NOW());`,
        [
          `aud-${Date.now()}`,
          session.user.id,
          shipmentId,
          `Created Draft Shipment ${reference} (${pallets.length} pallets, ${totalWeightKg} kg)`,
        ]
      );
    } catch {
      // Non-blocking audit log
    }

    return NextResponse.json(
      { success: true, id: shipmentId, message: `Shipment ${reference} created as Draft.` },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 400 });
  }
}

export async function PATCH(request: Request) {
  try {
    const scope = await getAuthScope();
    const session = await getCurrentSession();
    if (!session || (session.user.role !== 'admin' && session.user.role !== 'manager')) {
      return NextResponse.json(
        { success: false, message: 'Forbidden: Manager or Admin access required.' },
        { status: 403 }
      );
    }
    if (!scope.isAdmin && scope.isUnassigned) {
      return NextResponse.json(
        { success: false, message: 'No warehouse assigned to your account.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { id, action } = body;
    if (!id) {
      return NextResponse.json({ success: false, message: 'Shipment id is required.' }, { status: 400 });
    }

    if (!scope.isAdmin && scope.warehouseId) {
      const existing = await sql.query(
        `SELECT id, warehouse_id FROM shipments WHERE id = $1 LIMIT 1;`,
        [id]
      );
      if (!existing || existing.length === 0) {
        return NextResponse.json({ success: false, message: 'Shipment not found.' }, { status: 404 });
      }
      if (existing[0].warehouse_id && existing[0].warehouse_id !== scope.warehouseId) {
        return NextResponse.json(
          { success: false, message: 'Forbidden: Shipment belongs to another warehouse.' },
          { status: 403 }
        );
      }
    }

    if (action === 'approve_dispatch') {
      await sql.query(
        `UPDATE shipments SET status = 'In transit', approved_by_id = $2, updated_at = NOW() WHERE id = $1;`,
        [id, session.user.id]
      );
      try {
        await sql.query(
          `INSERT INTO system_audit_logs (id, user_id, action, entity_type, entity_id, details, created_at)
           VALUES ($1, $2, 'APPROVE_SHIPMENT_DISPATCH', 'Shipment', $3, 'Approved shipment dispatch (In transit)', NOW());`,
          [`aud-${Date.now()}`, session.user.id, id]
        );
      } catch {
        // Non-blocking audit log
      }
      return NextResponse.json({ success: true, message: 'Shipment dispatch approved (In transit).' });
    }

    if (action === 'confirm_arrival') {
      await sql.query(
        `UPDATE shipments SET status = 'Closed', updated_at = NOW() WHERE id = $1;`,
        [id]
      );
      try {
        await sql.query(
          `INSERT INTO system_audit_logs (id, user_id, action, entity_type, entity_id, details, created_at)
           VALUES ($1, $2, 'CONFIRM_SHIPMENT_ARRIVAL', 'Shipment', $3, 'Confirmed shipment arrival (Closed)', NOW());`,
          [`aud-${Date.now()}`, session.user.id, id]
        );
      } catch {
        // Non-blocking audit log
      }
      return NextResponse.json({ success: true, message: 'Shipment arrival confirmed (Closed).' });
    }

    return NextResponse.json({ success: false, message: 'Invalid action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 400 });
  }
}
