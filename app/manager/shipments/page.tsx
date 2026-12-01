// filepath: app/manager/shipments/page.tsx
'use client';

/**
 * @file app/manager/shipments/page.tsx
 * @description Shipments & Pallets Builder for VISTA Inventory Manager (Procedure M6).
 * Supports Draft -> Approve Dispatch (In transit) -> Confirm Arrival (Closed),
 * dimension validation (flag > 5m), automatic volume calculation, and multi-sheet Excel export.
 */

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import * as XLSX from 'xlsx';
import {
  Plane,
  Plus,
  CheckCircle2,
  PackageCheck,
  Download,
  X,
  AlertTriangle,
  Trash2,
  Loader2,
  Building2,
  ArrowLeft,
  Layers,
  ClipboardCheck,
  Search,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface PalletDraft {
  palletNumber: string;
  masterPalletNumber: string;
  lengthM: number;
  widthM: number;
  heightM: number;
  weightKg: number;
  dgConfirmed: boolean;
}

export default function ManagerShipmentsPage() {
  const [shipments, setShipments] = useState<any[]>([]);
  const [assignedWarehouseId, setAssignedWarehouseId] = useState<string>('');
  const [assignedWarehouseName, setAssignedWarehouseName] = useState<string>('');
  const [isUnassigned, setIsUnassigned] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // New Shipment form state
  const [reference, setReference] = useState('');
  const [appeal, setAppeal] = useState('');
  const [mode, setMode] = useState('Air');
  const [consignee, setConsignee] = useState('');
  const [shipper, setShipper] = useState('');
  const [awbNumber, setAwbNumber] = useState('');
  const [etd, setEtd] = useState('');
  const [eta, setEta] = useState('');
  const [totalValue, setTotalValue] = useState(0);
  const [pallets, setPallets] = useState<PalletDraft[]>([
    {
      palletNumber: 'PLT-01',
      masterPalletNumber: 'MP-01',
      lengthM: 1.2,
      widthM: 1.0,
      heightM: 1.1,
      weightKg: 185,
      dgConfirmed: true,
    },
  ]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const fetchShipments = async () => {
    try {
      setIsLoading(true);
      const [meRes, shpRes] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/shipments', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
      ]);
      if (meRes?.authenticated) {
        if (meRes.warehouseId) setAssignedWarehouseId(meRes.warehouseId);
        if (meRes.warehouseName) {
          setAssignedWarehouseName(meRes.warehouseName);
          setShipper((prev) => prev || meRes.warehouseName);
        }
        setIsUnassigned(Boolean(meRes.isUnassigned));
      }
      if (shpRes?.success && Array.isArray(shpRes.data)) {
        setShipments(shpRes.data);
      }
    } catch {
      showToast('Failed to load shipments.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchShipments();
  }, []);

  const filteredShipments = useMemo(() => {
    return shipments.filter((s) => {
      const matchStatus = statusFilter === 'All' || s.status === statusFilter;
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        String(s.reference || '').toLowerCase().includes(q) ||
        String(s.appeal || '').toLowerCase().includes(q) ||
        String(s.consignee || '').toLowerCase().includes(q) ||
        String(s.awb_number || '').toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [shipments, statusFilter, search]);

  const draftCount = shipments.filter((s) => s.status === 'Draft').length;
  const inTransitCount = shipments.filter((s) => s.status === 'In transit').length;
  const closedCount = shipments.filter((s) => s.status === 'Closed').length;

  const hasDimensionWarning = pallets.some(
    (p) => p.lengthM > 5 || p.widthM > 5 || p.heightM > 5
  );

  const handleCreateShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hasDimensionWarning) {
      setError('One or more pallet dimensions exceed 5 metres. Correct them before saving.');
      return;
    }
    try {
      setIsSubmitting(true);
      setError(null);
      const res = await fetch('/api/shipments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reference,
          appeal,
          mode,
          consignee,
          shipper: shipper || assignedWarehouseName,
          warehouseId: assignedWarehouseId || undefined,
          awbNumber,
          etd: etd || null,
          eta: eta || null,
          totalValue,
          pallets,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || 'Failed to create shipment.');
        return;
      }
      showToast(json.message);
      setIsModalOpen(false);
      setReference('');
      setAppeal('');
      setConsignee('');
      setShipper('');
      setAwbNumber('');
      await fetchShipments();
    } catch {
      setError('Network error creating shipment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStatusAction = async (id: string, action: 'approve_dispatch' | 'confirm_arrival') => {
    try {
      const res = await fetch('/api/shipments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action }),
      });
      const json = await res.json();
      if (json.success) {
        showToast(json.message);
        await fetchShipments();
      } else {
        showToast(json.message || 'Action failed.');
      }
    } catch {
      showToast('Error updating shipment status.');
    }
  };

  const handleExportManifest = (shp: any) => {
    const wb = XLSX.utils.book_new();
    const coverSheet = XLSX.utils.json_to_sheet([
      {
        Reference: shp.reference,
        Appeal: shp.appeal || '-',
        Mode: shp.mode,
        Consignee: shp.consignee || '-',
        Shipper: shp.shipper || '-',
        AWB: shp.awb_number || '-',
        ETD: shp.etd ? String(shp.etd).split('T')[0] : '-',
        ETA: shp.eta ? String(shp.eta).split('T')[0] : '-',
        TotalPallets: (shp.pallets || []).length,
        TotalWeightKg: Number(shp.total_weight_kg || 0),
        TotalVolumeCbm: Number(shp.total_volume_cbm || 0),
        TotalValue: Number(shp.total_value || 0),
        Status: shp.status,
      },
    ]);
    const palletRows = (shp.pallets || []).map((p: any) => ({
      'Pallet #': p.pallet_number,
      'Master Pallet #': p.master_pallet_number || '-',
      'Length (m)': Number(p.length_m),
      'Width (m)': Number(p.width_m),
      'Height (m)': Number(p.height_m),
      'Volume (cbm)': Number(p.volume_cbm),
      'Weight (kg)': Number(p.weight_kg),
      'DG Paperwork Confirmed': p.dg_confirmed ? 'Yes' : 'No',
    }));
    const palletSheet = XLSX.utils.json_to_sheet(
      palletRows.length > 0 ? palletRows : [{ Info: 'No pallets recorded' }]
    );

    XLSX.utils.book_append_sheet(wb, coverSheet, 'Summary');
    XLSX.utils.book_append_sheet(wb, palletSheet, 'Pallet List');
    XLSX.writeFile(wb, `Shipment_Manifest_${shp.reference.replace(/[^a-zA-Z0-9-_]/g, '_')}.xlsx`);
    showToast(`Generated Excel manifest for ${shp.reference}.`);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-2xl bg-[#0a2540] px-5 py-3.5 text-xs text-white shadow-2xl border border-slate-700">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="font-semibold">{toast}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-white p-6 border border-slate-200/90 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#008a90] flex items-center justify-center text-white shadow-xs">
            <Plane className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-black tracking-tight text-[#0a2540]">
                Shipments &amp; Pallets
              </h1>
              {assignedWarehouseName && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#008a90] bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200">
                  <Building2 className="w-3 h-3" />
                  {assignedWarehouseName}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Procedure M6: Build pallets for your assigned warehouse, validate dimensions (&le; 5m) &amp; DG paperwork, generate manifests, and approve dispatch.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
          <Link
            href="/manager"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Dashboard</span>
          </Link>
          <Link
            href="/manager/stock"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
          >
            <Layers className="w-3.5 h-3.5 text-[#008a90]" />
            <span>Stock</span>
          </Link>
          <Link
            href="/manager/approvals"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
          >
            <ClipboardCheck className="w-3.5 h-3.5 text-amber-600" />
            <span>Approvals</span>
          </Link>
          <button
            type="button"
            disabled={isUnassigned}
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#008a90] hover:bg-[#00747a] disabled:opacity-50 px-4 py-2 text-xs font-bold text-white shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Shipment</span>
          </button>
        </div>
      </div>

      {isUnassigned && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>Your manager account is not assigned to a warehouse facility yet. Contact an Administrator to assign a warehouse before creating shipments.</span>
        </div>
      )}

      {/* KPI Summary & Filter Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white p-4 border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Shipments</p>
          <p className="text-2xl font-black text-[#0a2540] mt-1 font-mono">{shipments.length}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-semibold text-amber-600 uppercase tracking-wider">Drafts</p>
          <p className="text-2xl font-black text-amber-700 mt-1 font-mono">{draftCount}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-semibold text-purple-600 uppercase tracking-wider">In Transit</p>
          <p className="text-2xl font-black text-purple-700 mt-1 font-mono">{inTransitCount}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-semibold text-emerald-600 uppercase tracking-wider">Closed / Arrived</p>
          <p className="text-2xl font-black text-emerald-700 mt-1 font-mono">{closedCount}</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between rounded-2xl bg-white p-4 border border-slate-200/90 shadow-xs">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search reference, appeal, consignee, or AWB..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:border-[#008a90]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-xs font-semibold bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 outline-none cursor-pointer"
        >
          <option value="All">All Statuses</option>
          <option value="Draft">Draft</option>
          <option value="In transit">In transit</option>
          <option value="Closed">Closed</option>
        </select>
      </div>

      {/* Shipments Table */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Reference &amp; AWB</th>
                <th className="py-3 px-4">Appeal, Route &amp; Mode</th>
                <th className="py-3 px-4">Pallets</th>
                <th className="py-3 px-4 text-right">Weight (kg)</th>
                <th className="py-3 px-4 text-right">Volume (cbm)</th>
                <th className="py-3 px-4">Status &amp; Sign-off</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#008a90]" />
                    Loading shipments...
                  </td>
                </tr>
              ) : filteredShipments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    No shipments found. Click &ldquo;+ New Shipment&rdquo; to build a pallet manifest.
                  </td>
                </tr>
              ) : (
                filteredShipments.map((s) => {
                  const isExpanded = expandedId === s.id;
                  return (
                    <React.Fragment key={s.id}>
                      <tr className="hover:bg-slate-50/80">
                        <td className="py-3 px-4">
                          <div className="font-mono font-bold text-[#0a2540]">{s.reference}</div>
                          {s.awb_number && (
                            <div className="text-[11px] text-slate-400">AWB: {s.awb_number}</div>
                          )}
                          {s.warehouse_name && (
                            <div className="text-[10px] text-[#008a90] font-semibold mt-0.5">{s.warehouse_name}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-800">{s.appeal || '-'} • {s.mode}</div>
                          <div className="text-[11px] text-slate-500">
                            {s.shipper || 'Origin'} &rarr; {s.consignee || 'Destination'}
                          </div>
                          {(s.etd || s.eta) && (
                            <div className="text-[10px] text-slate-400 font-mono">
                              ETD: {s.etd ? String(s.etd).split('T')[0] : '--'} | ETA: {s.eta ? String(s.eta).split('T')[0] : '--'}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : s.id)}
                            className="inline-flex items-center gap-1 font-mono font-bold text-slate-700 hover:text-[#008a90] cursor-pointer"
                          >
                            <span>{(s.pallets || []).length}</span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-700">
                          {Number(s.total_weight_kg || 0).toLocaleString()}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-slate-700">
                          {Number(s.total_volume_cbm || 0).toFixed(2)}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                              s.status === 'Closed'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : s.status === 'In transit'
                                ? 'bg-purple-50 text-purple-700 border border-purple-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {s.status}
                          </span>
                          {s.approved_by_name && (
                            <div className="text-[10px] text-slate-400 mt-0.5">Approved: {s.approved_by_name}</div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleExportManifest(s)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 cursor-pointer"
                            >
                              <Download className="w-3 h-3 text-[#008a90]" />
                              <span>Manifest</span>
                            </button>
                            {s.status === 'Draft' && (
                              <button
                                type="button"
                                onClick={() => handleStatusAction(s.id, 'approve_dispatch')}
                                className="inline-flex items-center gap-1 rounded-lg bg-[#008a90] hover:bg-[#00747a] px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                              >
                                <PackageCheck className="w-3 h-3" />
                                <span>Approve Dispatch</span>
                              </button>
                            )}
                            {s.status === 'In transit' && (
                              <button
                                type="button"
                                onClick={() => handleStatusAction(s.id, 'confirm_arrival')}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Confirm Arrival</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr className="bg-slate-50/60">
                          <td colSpan={7} className="px-6 py-3">
                            <div className="text-[11px] font-bold text-slate-600 mb-2">
                              Pallet Breakdown ({(s.pallets || []).length})
                            </div>
                            {(s.pallets || []).length === 0 ? (
                              <p className="text-xs text-slate-400">No pallets attached.</p>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                {(s.pallets || []).map((p: any) => (
                                  <div key={p.id} className="rounded-xl bg-white border border-slate-200 p-2.5 text-[11px]">
                                    <div className="flex items-center justify-between font-mono font-bold text-[#0a2540]">
                                      <span>{p.pallet_number}</span>
                                      <span className={p.dg_confirmed ? 'text-emerald-600' : 'text-rose-600'}>
                                        {p.dg_confirmed ? 'DG OK' : 'DG Pending'}
                                      </span>
                                    </div>
                                    <div className="text-slate-500 mt-1">
                                      {Number(p.length_m)}m &times; {Number(p.width_m)}m &times; {Number(p.height_m)}m ({Number(p.volume_cbm).toFixed(2)} cbm)
                                    </div>
                                    <div className="text-slate-600 font-semibold">{Number(p.weight_kg)} kg</div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Shipment Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h2 className="text-base font-bold text-[#0a2540]">New Shipment &amp; Pallets</h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {error && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                {error}
              </div>
            )}

            <form onSubmit={handleCreateShipment} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Reference *</label>
                  <input
                    type="text"
                    required
                    value={reference}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="CA-OTT-26-013/014"
                    className="w-full rounded-xl border border-slate-200 p-2.5 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Appeal</label>
                  <input
                    type="text"
                    value={appeal}
                    onChange={(e) => setAppeal(e.target.value)}
                    placeholder="HHS Nepal"
                    className="w-full rounded-xl border border-slate-200 p-2.5"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Transport Mode</label>
                  <select
                    value={mode}
                    onChange={(e) => setMode(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 p-2.5 bg-white"
                  >
                    <option value="Air">Air</option>
                    <option value="Sea">Sea</option>
                    <option value="Road">Road</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Consignee</label>
                  <input
                    type="text"
                    value={consignee}
                    onChange={(e) => setConsignee(e.target.value)}
                    placeholder="Nepal Red Cross Society"
                    className="w-full rounded-xl border border-slate-200 p-2.5"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Shipper</label>
                  <input
                    type="text"
                    value={shipper}
                    onChange={(e) => setShipper(e.target.value)}
                    placeholder="Canadian Red Cross"
                    className="w-full rounded-xl border border-slate-200 p-2.5"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">AWB / Waybill #</label>
                  <input
                    type="text"
                    value={awbNumber}
                    onChange={(e) => setAwbNumber(e.target.value)}
                    placeholder="AWB-2026-001"
                    className="w-full rounded-xl border border-slate-200 p-2.5 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">ETD</label>
                  <input type="date" value={etd} onChange={(e) => setEtd(e.target.value)} className="w-full rounded-xl border border-slate-200 p-2.5" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">ETA</label>
                  <input type="date" value={eta} onChange={(e) => setEta(e.target.value)} className="w-full rounded-xl border border-slate-200 p-2.5" />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Declared Value (CAD)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={totalValue}
                    onChange={(e) => setTotalValue(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 p-2.5 font-mono"
                  />
                </div>
              </div>

              {/* Pallets Section */}
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#0a2540]">Pallets ({pallets.length})</span>
                  <button
                    type="button"
                    onClick={() =>
                      setPallets((prev) => [
                        ...prev,
                        {
                          palletNumber: `PLT-0${prev.length + 1}`,
                          masterPalletNumber: 'MP-01',
                          lengthM: 1.2,
                          widthM: 1.0,
                          heightM: 1.0,
                          weightKg: 150,
                          dgConfirmed: true,
                        },
                      ])
                    }
                    className="text-xs font-bold text-[#008a90] hover:underline cursor-pointer"
                  >
                    + Add Pallet
                  </button>
                </div>

                {hasDimensionWarning && (
                  <div className="flex items-center gap-2 rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-amber-800">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>Warning: A pallet dimension exceeds 5 metres (e.g. 71 instead of 0.71).</span>
                  </div>
                )}

                {pallets.map((p, idx) => (
                  <div key={idx} className="grid grid-cols-7 gap-2 items-center rounded-xl border border-slate-200 p-2.5 bg-slate-50/60">
                    <input
                      type="text"
                      value={p.palletNumber}
                      onChange={(e) =>
                        setPallets((prev) => prev.map((x, i) => (i === idx ? { ...x, palletNumber: e.target.value } : x)))
                      }
                      placeholder="PLT-01"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 font-mono"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={p.lengthM}
                      onChange={(e) =>
                        setPallets((prev) => prev.map((x, i) => (i === idx ? { ...x, lengthM: Number(e.target.value) } : x)))
                      }
                      title="Length (m)"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 font-mono"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={p.widthM}
                      onChange={(e) =>
                        setPallets((prev) => prev.map((x, i) => (i === idx ? { ...x, widthM: Number(e.target.value) } : x)))
                      }
                      title="Width (m)"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 font-mono"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={p.heightM}
                      onChange={(e) =>
                        setPallets((prev) => prev.map((x, i) => (i === idx ? { ...x, heightM: Number(e.target.value) } : x)))
                      }
                      title="Height (m)"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 font-mono"
                    />
                    <input
                      type="number"
                      min="0"
                      value={p.weightKg}
                      onChange={(e) =>
                        setPallets((prev) => prev.map((x, i) => (i === idx ? { ...x, weightKg: Number(e.target.value) } : x)))
                      }
                      title="Weight (kg)"
                      className="rounded-lg border border-slate-200 bg-white p-1.5 font-mono"
                    />
                    <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={p.dgConfirmed}
                        onChange={(e) =>
                          setPallets((prev) => prev.map((x, i) => (i === idx ? { ...x, dgConfirmed: e.target.checked } : x)))
                        }
                      />
                      <span>DG OK</span>
                    </label>
                    <button
                      type="button"
                      disabled={pallets.length <= 1}
                      onClick={() => setPallets((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-rose-500 hover:text-rose-700 disabled:opacity-30 justify-self-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="rounded-xl bg-[#008a90] hover:bg-[#00747a] px-4 py-2 font-bold text-white cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting ? 'Saving...' : 'Create Draft Shipment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
