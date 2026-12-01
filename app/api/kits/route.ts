// filepath: app/api/kits/route.ts
import { NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import { getAuthScope } from '@/lib/auth-scope';
import { sql } from '@/lib/db';
import { getKits } from '@/lib/services/kit-service';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const scope = await getAuthScope();
    if (!scope.isAdmin && scope.isUnassigned) {
      return NextResponse.json({ success: true, data: [], unassigned: true });
    }

    const kits = await getKits(scope.isAdmin ? undefined : scope.warehouseId);
    return NextResponse.json({ success: true, data: kits });
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await getCurrentSession();
    if (!session || (session.user.role !== 'admin' && session.user.role !== 'manager')) {
      return NextResponse.json(
        { success: false, message: 'Forbidden: Admin or Manager access required.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const code = String(body.code || `KIT-${Date.now().toString().slice(-4)}`).trim().toUpperCase();
    const name = String(body.name || '').trim();
    if (!name) {
      return NextResponse.json({ success: false, message: 'Kit name is required.' }, { status: 400 });
    }

    const kitId = `kit-${Date.now()}`;
    await sql.query(
      `INSERT INTO kits (id, code, name, category, packaging_type, weight_kg, target_station, instructions, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, TRUE)
       ON CONFLICT (code) DO UPDATE SET
         name = EXCLUDED.name,
         category = EXCLUDED.category,
         packaging_type = EXCLUDED.packaging_type,
         weight_kg = EXCLUDED.weight_kg,
         target_station = EXCLUDED.target_station,
         instructions = EXCLUDED.instructions,
         deleted_at = NULL,
         is_active = TRUE,
         updated_at = NOW();`,
      [
        kitId,
        code,
        name,
        body.category || 'Medical Kits',
        body.packagingType || 'High-Impact ABS Case',
        Number(body.weightKg) || 1.5,
        body.targetStation || 'Station A1',
        body.description || 'Field medical preparation kit.',
      ]
    );

    const components: Array<{ itemCode?: string; itemId?: string; quantity: number; optional?: boolean }> =
      Array.isArray(body.components) ? body.components : [];

    for (let i = 0; i < components.length; i++) {
      const c = components[i];
      const itemLookup = c.itemId || c.itemCode;
      if (!itemLookup) continue;
      const itemRows = await sql.query(
        `SELECT id, subkit, COALESCE(dg, FALSE) as dg FROM items WHERE (id = $1 OR code = $1) AND deleted_at IS NULL LIMIT 1;`,
        [itemLookup]
      );
      if (itemRows && itemRows.length > 0) {
        const it = itemRows[0];
        await sql.query(
          `INSERT INTO kit_components (id, kit_id, item_id, quantity, is_optional, subkit, dg)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (kit_id, item_id) DO UPDATE SET quantity = EXCLUDED.quantity;`,
          [
            `kc-${Date.now()}-${i}`,
            kitId,
            it.id,
            Math.max(1, Number(c.quantity) || 1),
            Boolean(c.optional),
            it.subkit || 'General',
            Boolean(it.dg),
          ]
        );
      }
    }

    return NextResponse.json(
      { success: true, id: kitId, message: `Kit ${name} (${code}) saved.` },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, message: err.message }, { status: 400 });
  }
}
