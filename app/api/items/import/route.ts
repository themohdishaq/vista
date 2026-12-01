// filepath: app/api/items/import/route.ts
import { NextResponse } from 'next/server';
import { getCurrentSession } from '@/lib/auth';
import { bulkImportItems, dryRunImportItems, ImportItemRowInput } from '@/lib/services/item-service';
import * as XLSX from 'xlsx';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const session = await getCurrentSession();
    if (session?.user.role !== 'admin') {
      return NextResponse.json(
        { success: false, message: 'Forbidden: Super Admin only can import inventory.' },
        { status: 403 }
      );
    }

    const contentType = request.headers.get('content-type') || '';
    let parsedRows: ImportItemRowInput[] = [];
    let targetWarehouseId: string | undefined = undefined;
    let mode: 'dry_run' | 'commit' = 'commit';

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      const wh = formData.get('warehouseId') as string | null;
      const formMode = formData.get('mode') as string | null;
      if (formMode === 'dry_run') mode = 'dry_run';
      if (wh && wh !== 'wh-001') targetWarehouseId = wh;

      if (!file) {
        return NextResponse.json({ success: false, message: 'No file uploaded.' }, { status: 400 });
      }

      const bytes = await file.arrayBuffer();
      const buffer = Buffer.from(bytes);
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const firstSheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[firstSheetName];
      const rawJson = XLSX.utils.sheet_to_json(sheet);

      parsedRows = rawJson.map((row: any) => ({
        code:
          row['Item Code'] ||
          row['ItemNumber'] ||
          row['CRC Item Number'] ||
          row['Item number'] ||
          row['Code'] ||
          row['code'] ||
          row['SKU'],
        name:
          row['Item Name'] ||
          row['Product Description'] ||
          row['Product Name D365'] ||
          row['Product name'] ||
          row['Name'] ||
          row['name'] ||
          row['Title'],
        category: row['Category'] || row['category'] || row['Item group'],
        unit: row['Unit'] || row['UoM'] || row['UoM D365'] || row['Inventory unit'] || row['unit'] || 'Box',
        batchNumber:
          row['Batch Number'] ||
          row['BatchNumber'] ||
          row['Batch number'] ||
          row['batchNumber'] ||
          row['batch_number'] ||
          row['Batch'],
        subkit: row['Subkit'] || row['SubKit'] || row['Sub Kit'] || row['subkit'],
        module: row['Module'] || row['module'],
        boxCode: row['Box'] || row['Box Code'] || row['boxCode'],
        tray: row['Tray'] || row['tray'],
        dg: row['DG'] || row['dg'] || row['Hazardous material'],
        unitCost: row['Cost/Unit'] || row['Inventory price'] || row['Unit Cost'] || row['unitCost'] || 0,
        requiredQty: row['Required Qty'] || row['Required qty'] || row['requiredQty'] || 0,
        expiryDate: row['Expiry'] || row['Expiry Date'] || row['expiryDate'],
        stockQuantity:
          row['Quantity'] ||
          row['Stock Quantity'] ||
          row['QuantityOnHand'] ||
          row['Actual Qty'] ||
          row['Actual qty'] ||
          row['In Stock Qty'] ||
          row['Current Stock'] ||
          row['stockQuantity'] ||
          row['Qty'] ||
          0,
        reorderLevel: row['Reorder Level'] || row['Cutoff point'] || row['reorderLevel'] || 100,
        description: row['Description'] || row['Description D365'] || row['description'] || '',
      }));
    } else {
      const body = await request.json();
      parsedRows = body.items || [];
      if (body.warehouseId) targetWarehouseId = body.warehouseId;
      if (body.mode === 'dry_run') mode = 'dry_run';
    }

    if (parsedRows.length === 0) {
      return NextResponse.json(
        { success: false, message: 'No valid item rows detected in spreadsheet.' },
        { status: 400 }
      );
    }

    if (mode === 'dry_run') {
      const dryRunResult = await dryRunImportItems(parsedRows);
      return NextResponse.json({
        success: true,
        ...dryRunResult,
        message: `Dry run complete: ${dryRunResult.toCreate} new, ${dryRunResult.toUpdate} updates, ${dryRunResult.localItemCount} LOC- items, ${dryRunResult.rejectedCount} rejected.`,
      });
    }

    const result = await bulkImportItems(parsedRows, targetWarehouseId);

    return NextResponse.json({
      success: true,
      message: `Successfully imported ${result.importedCount} items into the database.`,
      importedCount: result.importedCount,
      errors: result.errors,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, message: 'Error processing spreadsheet import: ' + err.message },
      { status: 500 }
    );
  }
}
