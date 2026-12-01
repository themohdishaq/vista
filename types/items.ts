// filepath: types/items.ts
/**
 * @file types/items.ts
 * @description Strict TypeScript contracts for the VISTA Items Management Module.
 * Defines inventory items, categories, status enums, stock breakdown, and filter states.
 */

export type ItemCategory =
  | 'Medical Supplies'
  | 'Pharmaceuticals'
  | 'Equipment'
  | 'Hygiene'
  | 'Consumables';

export type ItemStatus = 'Active' | 'Inactive' | 'Low Stock' | 'Out of Stock';

export interface InventoryItem {
  id: string;
  code: string;               // e.g. "VST-001"
  name: string;               // e.g. "Surgical Mask"
  category: ItemCategory;
  unit: string;               // e.g. "Box", "Pack", "Bottle", "Unit"
  batchNumber?: string;       // e.g. "LOT-2026-01"
  subkit?: string;            // e.g. "Trauma Subkit A"
  module?: string;            // e.g. "Emergency Care"
  boxCode?: string;           // e.g. "CRC-DG1-1"
  tray?: string;              // e.g. "Compressor 3"
  dg?: boolean;               // Dangerous Goods flag
  unitCost?: number;          // Cost per unit
  requiredQty?: number;       // Required kit quantity
  isLocalItem?: boolean;      // True if temporary LOC- item without D365 code
  d365LinkedCode?: string;    // Official D365 code once linked
  stockQuantity: number;
  status: ItemStatus;
  expiryDate: string;         // e.g. "Dec 31, 2026" or "-"
  image?: string;
  description: string;
  availableStock: number;
  reservedStock: number;
  totalStock: number;
  batchTracking: boolean;
  expiryTracking: boolean;
  reorderLevel: number;
  warehouseId?: string;
  initialWarehouseId?: string;
}

export interface ItemsKPIData {
  totalItems: {
    value: string;
    change: string;
    isPositive: boolean;
    sparkline: number[];
  };
  categories: {
    value: string;
    change: string;
    isPositive: boolean;
    sparkline: number[];
  };
  warehouses: {
    value: string;
    change: string;
    isPositive: boolean;
    sparkline: number[];
  };
  lowStockItems: {
    value: string;
    change: string;
    isPositive: boolean;
    sparkline: number[];
  };
}

export type ItemsTabFilter = 'all' | 'active' | 'inactive';

