// filepath: app/manager/kits/page.tsx
'use client';

/**
 * @file app/manager/kits/page.tsx
 * @description Live Kit, Sub-Kit & Deployability Supervision for VISTA Inventory Manager (Procedure M5).
 * Fetches real kits, BOM components, stock gaps, DG flags, and deployability status from /api/kits.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Boxes,
  CheckCircle2,
  AlertTriangle,
  Download,
  RefreshCw,
  ShieldCheck,
  PackageCheck,
  Search,
  X,
  Loader2,
} from 'lucide-react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';

interface KitComponentLive {
  itemCode: string;
  itemName: string;
  quantity: number;
  availableQty?: number;
  gapQty?: number;
  unit: string;
  batchNumber?: string;
  subkit?: string;
  module?: string;
  dg?: boolean;
  optional?: boolean;
}

interface KitLive {
  id: string;
  code: string;
  name: string;
  category: string;
  componentCount: number;
  components: KitComponentLive[];
  status: string;
  deployableStatus?: 'Deployable' | 'Not Deployable';
  deployabilityReasons?: string[];
  description?: string;
  packagingType?: string;
  weightKg?: number;
  targetStation?: string;
}

export default function ManagerKitsPage() {
  const [kits, setKits] = useState<KitLive[]>([]);
  const [warehouseId, setWarehouseId] = useState<string>('');
  const [warehouseName, setWarehouseName] = useState<string>('Assigned Warehouse');
  const [selectedKit, setSelectedKit] = useState<KitLive | null>(null);
  const [search, setSearch] = useState('');
  const [filterDeploy, setFilterDeploy] = useState<'All' | 'Deployable' | 'Not Deployable'>('All');
  const [packQty, setPackQty] = useState<number>(1);
  const [isPacking, setIsPacking] = useState(false);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const showToast = (text: string, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchKits = async () => {
    try {
      setIsLoading(true);
      const [meRes, kitsRes] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/kits', { cache: 'no-store' }).then((r) => r.json()),
      ]);

      if (meRes?.authenticated) {
        if (meRes.warehouseId) setWarehouseId(meRes.warehouseId);
        if (meRes.warehouseName) setWarehouseName(meRes.warehouseName);
      }

      if (kitsRes?.success && Array.isArray(kitsRes.data)) {
        setKits(kitsRes.data);
      }
    } catch (err) {
      console.error('Failed to load live kits:', err);
      showToast('Failed to load kits from database.', true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchKits();
  }, []);

  const filteredKits = useMemo(() => {
    return kits.filter((k) => {
      const deployState = k.deployableStatus || 'Not Deployable';
      if (filterDeploy !== 'All' && deployState !== filterDeploy) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          k.code.toLowerCase().includes(q) ||
          k.name.toLowerCase().includes(q) ||
          (k.category || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [kits, filterDeploy, search]);

  const stats = useMemo(() => {
    const total = kits.length;
    const deployable = kits.filter((k) => k.deployableStatus === 'Deployable').length;
    const notDeployable = total - deployable;
    const totalComponents = kits.reduce((sum, k) => sum + (k.components?.length || k.componentCount || 0), 0);
    return { total, deployable, notDeployable, totalComponents };
  }, [kits]);

  const readinessChartData = useMemo(() => {
    return kits.slice(0, 8).map((k) => {
      const req = (k.components || []).reduce((s, c) => s + (Number(c.quantity) || 0), 0);
      const avail = (k.components || []).reduce(
        (s, c) => s + Math.min(Number(c.quantity) || 0, Number(c.availableQty) || 0),
        0
      );
      const gap = Math.max(0, req - avail);
      return {
        name: k.code,
        Available: avail,
        Gap: gap,
      };
    });
  }, [kits]);

  const deployPieData = useMemo(() => {
    return [
      { name: 'Deployable', value: stats.deployable, color: '#10b981' },
      { name: 'Not Deployable', value: stats.notDeployable, color: '#f43f5e' },
    ].filter((d) => d.value > 0);
  }, [stats]);

  const handlePackKit = async (kit: KitLive) => {
    if (!warehouseId) {
      showToast('No assigned warehouse found for packing.', true);
      return;
    }
    try {
      setIsPacking(true);
      const res = await fetch(`/api/kits/${encodeURIComponent(kit.id)}/pack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          warehouseId,
          quantity: Math.max(1, Number(packQty) || 1),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        showToast(json.message || 'Unable to pack kit (check component stock).', true);
        return;
      }
      showToast(`Packed ${packQty} x ${kit.name} in ${warehouseName}.`);
      setSelectedKit(null);
      await fetchKits();
    } catch {
      showToast('Network error packing kit.', true);
    } finally {
      setIsPacking(false);
    }
  };

  const handleExportPackingList = () => {
    const headers = [
      'Kit Code',
      'Kit Name',
      'Deployable Status',
      'Item Code',
      'Item Name',
      'Subkit',
      'Module',
      'Batch',
      'DG',
      'Required Qty',
      'Available Qty',
      'Gap Qty',
    ];
    const rows: string[] = [];
    for (const k of filteredKits) {
      const comps = k.components && k.components.length > 0 ? k.components : [null];
      for (const c of comps) {
        rows.push(
          [
            k.code,
            `"${k.name}"`,
            k.deployableStatus || 'Not Deployable',
            c ? c.itemCode : '-',
            c ? `"${c.itemName}"` : '"No BOM lines"',
            c ? `"${c.subkit || '-'}"` : '-',
            c ? `"${c.module || '-'}"` : '-',
            c ? c.batchNumber || '-' : '-',
            c ? (c.dg ? 'Yes' : 'No') : '-',
            c ? c.quantity : 0,
            c ? c.availableQty ?? 0 : 0,
            c ? c.gapQty ?? 0 : 0,
          ].join(',')
        );
      }
    }
    const blob = new Blob([headers.join(',') + '\n' + rows.join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `VISTA_Kits_BOM_Readiness_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Exported live kit BOM & deployability manifest.');
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-2xl px-5 py-3.5 text-xs shadow-2xl border ${
            toast.isError
              ? 'bg-rose-950 text-rose-100 border-rose-800'
              : 'bg-[#0a2540] text-white border-slate-700'
          }`}
        >
          {toast.isError ? (
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span className="font-semibold">{toast.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-white p-6 border border-slate-200/90 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-[#008a90] bg-teal-50 px-2 py-0.5 rounded border border-teal-200/80">
              PROCEDURE M5 • LIVE BOM
            </span>
            <span className="text-slate-300">•</span>
            <span className="text-xs text-slate-500">{warehouseName}</span>
          </div>
          <h1 className="font-sans text-2xl font-black tracking-tight text-[#0a2540] mt-1">
            Kits, Sub-Kits &amp; Deployability
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live bill-of-materials readiness from database stock: a kit is Deployable only when Gap = 0 and no line expires within 90 days.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={fetchKits}
            className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
            title="Refresh Live Kits"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#008a90]' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleExportPackingList}
            className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#008a90] hover:bg-[#00747a] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export BOM Manifest</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-slate-500">Total Kit Templates</div>
          <div className="text-2xl font-black text-[#0a2540] mt-1">{stats.total}</div>
        </div>
        <div className="rounded-2xl bg-emerald-50/60 border border-emerald-200/80 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-emerald-700">Deployable Kits</div>
          <div className="text-2xl font-black text-emerald-700 mt-1">{stats.deployable}</div>
        </div>
        <div className="rounded-2xl bg-rose-50/60 border border-rose-200/80 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-rose-700">Not Deployable (Gaps/Expiry)</div>
          <div className="text-2xl font-black text-rose-700 mt-1">{stats.notDeployable}</div>
        </div>
        <div className="rounded-2xl bg-white border border-slate-200/90 p-4 shadow-2xs">
          <div className="text-[11px] font-bold uppercase text-slate-500">Tracked BOM Lines</div>
          <div className="text-2xl font-black text-[#008a90] mt-1">{stats.totalComponents}</div>
        </div>
      </div>

      {/* Live Visualizations */}
      {kits.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs">
            <h3 className="text-sm font-bold text-[#0a2540] mb-1">
              Kit Component Readiness (Available vs. Gap Units)
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Live comparison of available stock against required BOM quantities per kit.
            </p>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={readinessChartData} margin={{ top: 5, right: 10, left: -15, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="Available" stackId="a" fill="#008a90" radius={[0, 0, 0, 0]} />
                  <Bar dataKey="Gap" stackId="a" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-4 rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs flex flex-col justify-between">
            <div>
              <h3 className="text-sm font-bold text-[#0a2540] mb-1">Deployability Status</h3>
              <p className="text-xs text-slate-500">Ready vs. blocked kits</p>
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={deployPieData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={42}
                    outerRadius={68}
                    paddingAngle={4}
                  >
                    {deployPieData.map((entry, idx) => (
                      <Cell key={idx} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex items-center justify-center gap-4 text-xs font-semibold">
              <span className="flex items-center gap-1.5 text-emerald-700">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                Deployable ({stats.deployable})
              </span>
              <span className="flex items-center gap-1.5 text-rose-700">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                Blocked ({stats.notDeployable})
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search kit code, name or category..."
            className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs focus:border-[#008a90] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1 text-xs">
          {(['All', 'Deployable', 'Not Deployable'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterDeploy(st)}
              className={`px-3 py-1 rounded-lg font-semibold cursor-pointer ${
                filterDeploy === st ? 'bg-[#008a90] text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Live Kits Grid */}
      {isLoading ? (
        <div className="py-12 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200">
          <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#008a90]" />
          Loading live kits and BOM availability...
        </div>
      ) : filteredKits.length === 0 ? (
        <div className="py-12 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200">
          No kits found in database. Admin can create kits at /admin/kits.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredKits.map((kit) => {
            const isDeployable = kit.deployableStatus === 'Deployable';
            const reasons = kit.deployabilityReasons || [];
            return (
              <div
                key={kit.id}
                className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs flex flex-col justify-between hover:shadow-md transition-shadow"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="font-mono text-xs font-bold text-[#008a90] bg-teal-50 px-2 py-0.5 rounded border border-teal-200/80">
                      {kit.code}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isDeployable
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {isDeployable ? (
                        <ShieldCheck className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}
                      {kit.deployableStatus || 'Not Deployable'}
                    </span>
                  </div>

                  <h3 className="font-bold text-slate-900 text-sm">{kit.name}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {kit.category} • {(kit.components || []).length} BOM lines • {kit.weightKg || 0} kg
                  </p>

                  {reasons.length > 0 && (
                    <div className="mt-3 rounded-xl bg-rose-50/70 border border-rose-200/80 p-2.5 text-[11px] text-rose-800 space-y-1">
                      {reasons.slice(0, 2).map((r, i) => (
                        <div key={i} className="truncate" title={r}>
                          • {r}
                        </div>
                      ))}
                      {reasons.length > 2 && (
                        <div className="font-semibold">+{reasons.length - 2} more issue(s)</div>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-[11px] text-slate-500">
                    {kit.packagingType || 'Standard Case'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedKit(kit);
                      setPackQty(1);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#008a90] hover:bg-[#00747a] text-white text-[11px] font-bold cursor-pointer"
                  >
                    <Boxes className="w-3.5 h-3.5" />
                    <span>Inspect BOM &amp; Pack</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* BOM Inspector & Pack Modal */}
      {selectedKit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h2 className="text-base font-bold text-[#0a2540]">
                  {selectedKit.code} — {selectedKit.name}
                </h2>
                <p className="text-xs text-slate-500">
                  Live Bill of Materials, Required vs. Available &amp; Gap check
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedKit(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3">Item Code</th>
                    <th className="py-2.5 px-3">Item Name</th>
                    <th className="py-2.5 px-3">Subkit / Module</th>
                    <th className="py-2.5 px-3">DG</th>
                    <th className="py-2.5 px-3 text-right">Required</th>
                    <th className="py-2.5 px-3 text-right">Available</th>
                    <th className="py-2.5 px-3 text-right">Gap</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(selectedKit.components || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-400">
                        No BOM components linked to this kit yet.
                      </td>
                    </tr>
                  ) : (
                    selectedKit.components.map((c, idx) => (
                      <tr key={idx}>
                        <td className="py-2.5 px-3 font-mono font-bold text-[#008a90]">{c.itemCode}</td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800">{c.itemName}</td>
                        <td className="py-2.5 px-3 text-slate-500">
                          {c.subkit || '-'} / {c.module || '-'}
                        </td>
                        <td className="py-2.5 px-3">
                          {c.dg ? (
                            <span className="px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-bold text-[10px]">
                              DG
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold">{c.quantity}</td>
                        <td className="py-2.5 px-3 text-right font-mono">{c.availableQty ?? 0}</td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold ${
                            (c.gapQty ?? 0) > 0 ? 'text-rose-600' : 'text-emerald-600'
                          }`}
                        >
                          {c.gapQty ?? 0}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-700">Pack Qty in {warehouseName}:</span>
                <input
                  type="number"
                  min={1}
                  value={packQty}
                  onChange={(e) => setPackQty(Math.max(1, Number(e.target.value)))}
                  className="w-20 rounded-xl border border-slate-200 p-2 font-mono font-bold text-center"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedKit(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 font-semibold text-slate-600 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={isPacking || (selectedKit.components || []).length === 0}
                  onClick={() => handlePackKit(selectedKit)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#008a90] hover:bg-[#00747a] px-4 py-2 font-bold text-white cursor-pointer disabled:opacity-50"
                >
                  <PackageCheck className="w-4 h-4" />
                  <span>{isPacking ? 'Packing...' : 'Pack Kit from Stock'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
