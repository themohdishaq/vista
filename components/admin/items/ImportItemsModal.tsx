// filepath: components/admin/items/ImportItemsModal.tsx
'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Upload,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  AlertCircle,
  Building2,
} from 'lucide-react';

interface ImportItemsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess?: () => void;
  warehouses?: { id: string; name: string; city?: string }[];
}

export function ImportItemsModal({
  isOpen,
  onClose,
  onImportSuccess,
  warehouses: propWarehouses = [],
}: ImportItemsModalProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string; city?: string }[]>(propWarehouses);
  const [warehouseId, setWarehouseId] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successCount, setSuccessCount] = useState<number | null>(null);
  const [dryRunResult, setDryRunResult] = useState<{
    totalRows: number;
    toCreate: number;
    toUpdate: number;
    localItemCount: number;
    rejectedCount: number;
    rejectedRows: Array<{ rowNumber: number; name: string; reason: string }>;
  } | null>(null);

  useEffect(() => {
    if (propWarehouses.length > 0) {
      setWarehouses(propWarehouses);
      if (!warehouseId) setWarehouseId(propWarehouses[0].id);
    } else {
      fetch('/api/warehouses')
        .then((res) => res.json())
        .then((data) => {
          if (data.success && Array.isArray(data.data) && data.data.length > 0) {
            setWarehouses(data.data);
            setWarehouseId(data.data[0].id);
          }
        })
        .catch(() => {});
    }
  }, [propWarehouses, isOpen]);

  if (!isOpen) return null;

  const handleDownloadTemplate = () => {
    const csv = `Item Code,Item Name,Category,Unit,Batch Number,Subkit,Module,Stock Quantity,Reorder Level,Description
VST-101,Digital Blood Pressure Monitor,Equipment,Unit,LOT-BP-2026,Diagnostics Subkit,Primary Care,50,15,Automatic upper arm digital BP monitor with cuff.
VST-102,Sterile Surgical Blade #10,Consumables,Box,LOT-BLD-2026,Trauma Subkit A,Surgical Module,200,50,Carbon steel sterile surgical scalpel blades box of 100.
VST-103,Ibuprofen 400mg Film-Coated,Pharmaceuticals,Pack,LOT-IBU-2026,Pharmacy Subkit,Outpatient Care,500,100,Nonsteroidal anti-inflammatory drug blister pack.
VST-104,Chlorhexidine Gluconate 4%,Hygiene,Bottle,LOT-CHG-2026,Sterilization Subkit,Infection Control,120,30,Surgical hand scrub antiseptic solution 500ml.`;

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'FIM_Item_Import_Template.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    setDryRunResult(null);
    setSuccessCount(null);
    if (e.target.files && e.target.files[0]) {
      setSelectedFile(e.target.files[0]);
    }
  };

  const runImportRequest = async (mode: 'dry_run' | 'commit') => {
    if (!selectedFile) {
      setError('Please choose an Excel (.xlsx, .xls) or CSV file to import.');
      return;
    }

    setIsProcessing(true);
    setError(null);

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('warehouseId', warehouseId || 'wh-001');
      formData.append('mode', mode);

      const res = await fetch('/api/items/import', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setError(data.message || 'Failed to process spreadsheet.');
        setIsProcessing(false);
        return;
      }

      if (mode === 'dry_run') {
        setDryRunResult({
          totalRows: data.totalRows || 0,
          toCreate: data.toCreate || 0,
          toUpdate: data.toUpdate || 0,
          localItemCount: data.localItemCount || 0,
          rejectedCount: data.rejectedCount || 0,
          rejectedRows: data.rejectedRows || [],
        });
        setIsProcessing(false);
        return;
      }

      setSuccessCount(data.importedCount);
      setIsProcessing(false);

      setTimeout(() => {
        if (onImportSuccess) onImportSuccess();
        onClose();
      }, 1200);
    } catch (err: any) {
      setError('Network or upload error: ' + err.message);
      setIsProcessing(false);
    }
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    await runImportRequest(dryRunResult ? 'commit' : 'dry_run');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-50 border border-teal-100 flex items-center justify-center text-[#008a90]">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-slate-800 text-base">
                Import Items from Excel / CSV
              </h3>
              <p className="text-xs text-slate-500">
                Bulk register SKUs and allocate initial warehouse stock balances
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 hover:bg-slate-200/50 p-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleImport} className="p-6 overflow-y-auto space-y-4 text-xs">
          {/* Template Download Banner */}
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-teal-50/60 border border-teal-200/80">
            <div className="space-y-0.5">
              <span className="font-bold text-[#008a90] block">Spreadsheet Template</span>
              <span className="text-[11px] text-slate-500 block">
                Download the standardized CSV schema with column headers
              </span>
            </div>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-teal-200 text-[#008a90] font-bold text-xs hover:bg-teal-50 transition-colors shadow-2xs cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Template</span>
            </button>
          </div>

          {/* Warehouse Selector (Dynamic from DB / API) */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Initial Stock Destination Warehouse
            </label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <select
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 bg-slate-50 focus:bg-white focus:outline-none cursor-pointer"
              >
                {warehouses.map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.name} {wh.city ? `(${wh.city})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Drag & Drop Upload Zone */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Upload Spreadsheet File (.xlsx, .xls, .csv)
            </label>
            <div className="border-2 border-dashed border-slate-200 rounded-2xl p-6 text-center hover:border-[#008a90] hover:bg-teal-50/20 transition-all cursor-pointer relative">
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              <Upload className="w-7 h-7 text-[#008a90] mx-auto mb-2" />
              <div className="font-semibold text-slate-700">
                {selectedFile ? selectedFile.name : 'Click to select or drag and drop file'}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Supports Excel (.xlsx, .xls) and Comma-Separated Values (.csv) up to 10MB
              </div>
            </div>
          </div>

          {/* Dry Run Result Preview (Procedures A3 & A4) */}
          {dryRunResult && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0a2540]">Dry Run Summary ({dryRunResult.totalRows} rows)</span>
                <span className="text-[11px] font-semibold text-[#008a90]">Ready to Commit</span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="rounded-lg bg-white p-2 border border-slate-200">
                  <div className="text-[10px] text-slate-500">Create</div>
                  <div className="font-mono font-bold text-emerald-600">{dryRunResult.toCreate}</div>
                </div>
                <div className="rounded-lg bg-white p-2 border border-slate-200">
                  <div className="text-[10px] text-slate-500">Update</div>
                  <div className="font-mono font-bold text-sky-600">{dryRunResult.toUpdate}</div>
                </div>
                <div className="rounded-lg bg-white p-2 border border-slate-200">
                  <div className="text-[10px] text-slate-500">LOC- Items</div>
                  <div className="font-mono font-bold text-amber-600">{dryRunResult.localItemCount}</div>
                </div>
                <div className="rounded-lg bg-white p-2 border border-slate-200">
                  <div className="text-[10px] text-slate-500">Rejected</div>
                  <div className="font-mono font-bold text-rose-600">{dryRunResult.rejectedCount}</div>
                </div>
              </div>
              {dryRunResult.rejectedRows.length > 0 && (
                <div className="max-h-24 overflow-y-auto rounded-lg bg-rose-50 border border-rose-200 p-2 text-[11px] text-rose-800 space-y-1">
                  {dryRunResult.rejectedRows.slice(0, 5).map((r) => (
                    <div key={r.rowNumber}>
                      Row {r.rowNumber} ({r.name}): {r.reason}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Error Message */}
          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
              <span>{error}</span>
            </div>
          )}

          {/* Success Message */}
          {successCount !== null && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>Successfully imported {successCount} item(s) into database!</span>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => runImportRequest('dry_run')}
              disabled={isProcessing || !selectedFile}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#008a90] text-[#008a90] hover:bg-teal-50 font-bold disabled:opacity-50 cursor-pointer"
            >
              <span>Dry Run</span>
            </button>
            <button
              type="button"
              onClick={() => runImportRequest('commit')}
              disabled={isProcessing || !selectedFile}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#008a90] hover:bg-[#00747a] text-white font-bold disabled:opacity-50 cursor-pointer shadow-md shadow-teal-950/20"
            >
              {isProcessing ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  <span>{dryRunResult ? 'Commit Import' : 'Commit Direct'}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
