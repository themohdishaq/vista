// filepath: app/manager/reports/page.tsx
'use client';

/**
 * @file app/manager/reports/page.tsx
 * @description Operational & Inventory Reporting for VISTA Warehouse Manager.
 * Scoped strictly to the manager's assigned warehouse.
 * Compiles live stock, discrepancy, and return summaries and submits reports to Super Admin.
 */

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  FileText,
  Building2,
  Download,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Layers,
  ClipboardCheck,
  Search,
  Send,
  Package,
  ShieldAlert,
} from 'lucide-react';
import { ManagerGeneratedReport } from '@/types/manager';

export default function ManagerReportsPage() {
  const [reports, setReports] = useState<ManagerGeneratedReport[]>([]);
  const [selectedFacility, setSelectedFacility] = useState('Assigned Warehouse');
  const [isUnassigned, setIsUnassigned] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmittingToAdmin, setIsSubmittingToAdmin] = useState(false);
  const [search, setSearch] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Live warehouse metrics
  const [totalSkus, setTotalSkus] = useState(0);
  const [totalUnits, setTotalUnits] = useState(0);
  const [lowStockCount, setLowStockCount] = useState(0);
  const [openDiscrepancies, setOpenDiscrepancies] = useState(0);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const fetchReportsData = async () => {
    try {
      setIsLoading(true);
      const [meRes, repRes, stockRes, incRes] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/reports?dateRange=30D', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/stock', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/staff/incidents', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
      ]);

      const facilityName = meRes?.warehouseName || 'Assigned Warehouse';
      if (meRes?.warehouseName) {
        setSelectedFacility(meRes.warehouseName);
      }
      setIsUnassigned(Boolean(meRes?.isUnassigned));

      if (stockRes?.success && Array.isArray(stockRes.data)) {
        setTotalSkus(stockRes.data.length);
        setTotalUnits(
          stockRes.data.reduce((sum: number, s: any) => sum + (Number(s.available) || 0), 0)
        );
        setLowStockCount(
          stockRes.data.filter(
            (s: any) => s.status === 'Low Stock' || s.status === 'Out of Stock' || Number(s.available) <= 10
          ).length
        );
      }

      if (incRes?.success && Array.isArray(incRes.data)) {
        setOpenDiscrepancies(
          incRes.data.filter(
            (i: any) => i.status !== 'Resolved' && i.status !== 'Resolved - Written Off'
          ).length
        );
      }

      if (repRes?.success && repRes?.data) {
        const mappedReports: ManagerGeneratedReport[] = (repRes.data.generatedReports || []).map(
          (r: any, idx: number) => ({
            id: r.id || `rep-${idx}`,
            reportCode: `RPT-${new Date().getFullYear()}-${String(idx + 1).padStart(3, '0')}`,
            name: r.name,
            category: r.category || 'Inventory & Operations',
            facility: r.warehouse || facilityName,
            generatedAt: r.generatedOn || 'Recently',
            generatedBy: r.generatedBy || 'Inventory Manager',
            format: r.format || 'CSV',
            recordCount: Number(r.recordCount) || 0,
            status: 'Completed',
            downloadUrl: '#',
          })
        );
        setReports(mappedReports);
      }
    } catch (e) {
      console.error('Failed to load manager reports:', e);
      showToast('Error loading warehouse reports.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchReportsData();
  }, []);

  const handleDownloadReport = async (report: ManagerGeneratedReport) => {
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate',
          reportType: report.name,
          category: report.category,
          warehouse: selectedFacility,
          dateRange: 'Last 30 Days',
          format: 'CSV',
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.content) {
        const blob = new Blob([json.content], { type: json.mimeType || 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', json.fileName || `${report.reportCode}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        showToast(`Downloaded ${json.fileName || report.reportCode}.`);
      } else {
        showToast(json.message || 'Failed to generate CSV download.');
      }
    } catch {
      showToast('Network error downloading report.');
    }
  };

  const handleSubmitReportToAdmin = async () => {
    try {
      setIsSubmittingToAdmin(true);
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'submit_to_admin',
          reportType: `Warehouse Summary Report (${selectedFacility})`,
          category: 'Inventory & Operations',
          warehouse: selectedFacility,
          dateRange: 'Last 30 Days',
          format: 'CSV',
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(json.message || `Warehouse report submitted to Super Admin.`);
        await fetchReportsData();
      } else {
        showToast(json.message || 'Failed to submit report to Admin.');
      }
    } catch {
      showToast('Network error submitting report to Admin.');
    } finally {
      setIsSubmittingToAdmin(false);
    }
  };

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.reportCode.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.facility.toLowerCase().includes(q)
    );
  }, [reports, search]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-2xl bg-[#0a2540] px-5 py-3.5 text-xs text-white shadow-2xl border border-slate-700 animate-in slide-in-from-bottom-5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="font-semibold">{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="ml-2 text-slate-400 hover:text-white cursor-pointer font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-white p-6 border border-slate-200/90 shadow-xs">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-mono text-xs font-bold text-[#008a90] bg-teal-50 px-2 py-0.5 rounded border border-teal-200/80">
              WAREHOUSE REPORTING
            </span>
            {selectedFacility && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#008a90] bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200">
                <Building2 className="w-3 h-3" />
                {selectedFacility}
              </span>
            )}
          </div>
          <h1 className="font-sans text-2xl font-black tracking-tight text-[#0a2540] mt-1">
            Warehouse Inventory &amp; Operations Reports
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Compile live warehouse stock, low-stock, and discrepancy summaries and submit reports to Admin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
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
            onClick={fetchReportsData}
            className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#008a90]' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleSubmitReportToAdmin}
            disabled={isSubmittingToAdmin || isUnassigned}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#008a90] hover:bg-[#00747a] disabled:opacity-50 px-4 py-2 text-xs font-bold text-white shadow-xs transition-colors cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{isSubmittingToAdmin ? 'Submitting...' : 'Submit Report to Admin'}</span>
          </button>
        </div>
      </div>

      {isUnassigned && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>Your manager account is not assigned to a warehouse facility yet. Contact an Administrator to assign a warehouse.</span>
        </div>
      )}

      {/* Live Warehouse KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Active SKUs in Facility</span>
            <Package className="w-4 h-4 text-[#008a90]" />
          </div>
          <div className="text-2xl font-black text-[#0a2540] mt-2 font-mono">{totalSkus}</div>
          <p className="text-[11px] text-slate-400 mt-1">{totalUnits.toLocaleString()} total available units</p>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Low / Out-of-Stock Alerts</span>
            <AlertTriangle className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-700 mt-2 font-mono">{lowStockCount}</div>
          <p className="text-[11px] text-slate-400 mt-1">Items requiring replenishment</p>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Open Discrepancies</span>
            <ShieldAlert className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-2xl font-black text-rose-700 mt-2 font-mono">{openDiscrepancies}</div>
          <p className="text-[11px] text-slate-400 mt-1">Pending manager reconciliation</p>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Compiled Reports</span>
            <FileText className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-2 font-mono">{reports.length}</div>
          <p className="text-[11px] text-slate-400 mt-1">Available for CSV download</p>
        </div>
      </div>

      {/* Reports Table */}
      <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#0a2540]">
              Generated &amp; Submitted Reports ({filteredReports.length})
            </h2>
            <p className="text-[11px] text-slate-500">
              Click Download CSV to export live warehouse data for any compiled report.
            </p>
          </div>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search report name or code..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 placeholder:text-slate-400 focus:outline-hidden focus:border-[#008a90] w-64"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                <th className="py-3 px-4">Report Code &amp; Name</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Assigned Facility</th>
                <th className="py-3 px-4">Generated By</th>
                <th className="py-3 px-4">Generated Date</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Download</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredReports.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    No reports compiled yet. Click &ldquo;Submit Report to Admin&rdquo; to generate a live warehouse summary.
                  </td>
                </tr>
              ) : (
                filteredReports.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <span className="font-mono text-[11px] font-bold text-[#008a90] block">
                        {r.reportCode}
                      </span>
                      <span className="font-bold text-slate-900">{r.name}</span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700">
                        {r.category}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-700">{r.facility}</td>
                    <td className="py-3.5 px-4 text-slate-600">{r.generatedBy}</td>
                    <td className="py-3.5 px-4 text-slate-500 text-[11px]">{r.generatedAt}</td>
                    <td className="py-3.5 px-4">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <CheckCircle2 className="w-3 h-3" />
                        {r.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDownloadReport(r)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-700 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-[#008a90]" />
                        <span>CSV</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
