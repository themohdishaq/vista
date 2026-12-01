// filepath: app/manager/discrepancies/page.tsx
'use client';

/**
 * @file app/manager/discrepancies/page.tsx
 * @description Dedicated Shortages & Discrepancies Management for the VISTA Inventory Manager.
 * Real-time floor incidents, damaged stock quarantine, and discrepancy resolutions.
 */

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ShieldAlert,
  CheckCircle2,
  Download,
  RefreshCw,
  Building2,
  AlertTriangle,
  ArrowLeft,
  Layers,
  ClipboardCheck,
} from 'lucide-react';
import { DiscrepancyShortageTable } from '@/components/manager/dashboard/DiscrepancyShortageTable';
import { LogDiscrepancyModal } from '@/components/manager/dashboard/LogDiscrepancyModal';
import { DiscrepancyRecord } from '@/types/manager';

export default function ManagerDiscrepanciesPage() {
  const [discrepancies, setDiscrepancies] = useState<DiscrepancyRecord[]>([]);
  const [liveItems, setLiveItems] = useState<Array<{ id: string; code: string; name: string; unit: string }>>([]);
  const [assignedWarehouseName, setAssignedWarehouseName] = useState('Assigned Warehouse');
  const [managerName, setManagerName] = useState('Warehouse Manager');
  const [isUnassigned, setIsUnassigned] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchDiscrepancies = async () => {
    try {
      setIsLoading(true);
      const [meRes, itemsRes, incRes] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/items', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/staff/incidents', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
      ]);

      if (meRes?.authenticated) {
        if (meRes.warehouseName) setAssignedWarehouseName(meRes.warehouseName);
        if (meRes.user?.name) setManagerName(meRes.user.name);
        setIsUnassigned(Boolean(meRes.isUnassigned));
      }

      if (itemsRes?.success && Array.isArray(itemsRes.data)) {
        setLiveItems(itemsRes.data);
      }

      if (incRes?.success && Array.isArray(incRes.data)) {
        const mapped: DiscrepancyRecord[] = incRes.data.map((inc: any) => {
          const qty = Math.abs(Number(inc.quantity) || 1);
          const mappedStatus: DiscrepancyRecord['status'] =
            inc.status === 'Resolved' || inc.status === 'Resolved - Written Off'
              ? 'Resolved'
              : inc.status === 'Quarantined'
              ? 'Quarantined'
              : 'Investigating';

          return {
            id: inc.id,
            refNo: inc.ticket_number || inc.ticketNo || inc.id,
            itemCode: inc.item_code || inc.itemCode || 'SKU',
            itemName: inc.item_name || inc.itemName || 'Inventory Item',
            issueType: (inc.type === 'Damaged'
              ? 'Damaged'
              : inc.type === 'Variance'
              ? 'Variance'
              : inc.type === 'Expired'
              ? 'Expired'
              : 'Shortage') as DiscrepancyRecord['issueType'],
            expectedQty: qty,
            actualQty: 0,
            variance: -qty,
            unit: 'Units',
            warehouse: inc.warehouse_name || assignedWarehouseName,
            location: inc.batch_number ? `Batch ${inc.batch_number}` : 'Assigned Floor Zone',
            reportedBy: inc.reported_by_name || inc.reportedBy || 'Floor Staff',
            date: inc.created_at
              ? new Date(inc.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
              : 'Recently',
            status: mappedStatus,
            resolutionNotes: inc.description || inc.resolution_notes,
          };
        });
        setDiscrepancies(mapped);
      }
    } catch (err) {
      console.error('Failed to fetch discrepancies:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDiscrepancies();
  }, []);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const handleAdd = async (rec: DiscrepancyRecord) => {
    try {
      const res = await fetch('/api/staff/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: rec.issueType,
          itemId: rec.itemCode,
          quantity: Math.abs(rec.variance) || 1,
          description: rec.resolutionNotes || `Manager discrepancy log: ${rec.refNo}`,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(`Logged discrepancy ${json.ticketNumber || rec.refNo}.`);
        await fetchDiscrepancies();
      } else {
        showToast(json.message || 'Failed to log discrepancy.');
      }
    } catch {
      showToast('Network error logging discrepancy.');
    }
  };

  const handleResolve = async (d: DiscrepancyRecord) => {
    try {
      const res = await fetch('/api/staff/incidents', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: d.id,
          status: 'Resolved',
          notes: `Reconciled and verified by ${managerName}.`,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(`Discrepancy ${d.refNo} marked as resolved.`);
        await fetchDiscrepancies();
      } else {
        showToast(json.message || 'Failed to resolve discrepancy.');
      }
    } catch {
      showToast('Failed to resolve discrepancy.');
    }
  };

  const handleExportCSV = () => {
    const headers = ['Ticket #', 'Type', 'SKU', 'Item Name', 'Expected', 'Actual', 'Variance', 'Facility', 'Reported By', 'Date', 'Status', 'Notes'];
    const rows = discrepancies.map((d) => [
      d.refNo,
      d.issueType,
      d.itemCode,
      `"${d.itemName}"`,
      d.expectedQty,
      d.actualQty,
      d.variance,
      `"${d.warehouse}"`,
      `"${d.reportedBy}"`,
      `"${d.date}"`,
      d.status,
      `"${(d.resolutionNotes || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encoded = encodeURI(csvContent);
    const link = document.createElement('a');
    link.href = encoded;
    link.download = `FIM-Discrepancies-Log-${Date.now()}.csv`;
    link.click();
    showToast('Exported discrepancies ledger.');
  };

  return (
    <div className="space-y-6 pb-12">
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2.5 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl text-xs border border-slate-700 animate-in slide-in-from-top-4 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#9333ea] flex items-center justify-center text-white shadow-xs">
            <ShieldAlert className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                Shortages &amp; Discrepancy Log
              </h1>
              {assignedWarehouseName && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#008a90] bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200">
                  <Building2 className="w-3 h-3" />
                  {assignedWarehouseName}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Review floor staff shortage escalations, damaged stock, and count variances for your assigned warehouse
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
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
            onClick={fetchDiscrepancies}
            className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#008a90]' : ''}`} />
          </button>
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#008a90] hover:bg-[#00747a] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Incident Log</span>
          </button>
        </div>
      </div>

      {isUnassigned && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>Your manager account is not assigned to a warehouse facility yet. Contact an Administrator to assign a warehouse.</span>
        </div>
      )}

      <DiscrepancyShortageTable
        discrepancies={discrepancies}
        onLogDiscrepancy={() => setIsModalOpen(true)}
        onResolveDiscrepancy={handleResolve}
      />

      <LogDiscrepancyModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onAddDiscrepancy={handleAdd}
        items={liveItems}
        assignedWarehouseName={assignedWarehouseName}
        managerName={managerName}
      />
    </div>
  );
}
