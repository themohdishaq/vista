// filepath: app/manager/approvals/page.tsx
'use client';

/**
 * @file app/manager/approvals/page.tsx
 * @description Dedicated Approvals Center for the VISTA Inventory Manager.
 * Consolidates stock requests (including DG approvals), inter-warehouse transfers,
 * local spot purchases, stock adjustments, and local item (LOC-) requests.
 */

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ClipboardCheck,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  FileCheck,
  ArrowLeftRight,
  SlidersHorizontal,
  Receipt,
  ArrowLeft,
} from 'lucide-react';
import { PendingApprovalsQueue } from '@/components/manager/dashboard/PendingApprovalsQueue';
import { ReviewApprovalModal } from '@/components/manager/dashboard/ReviewApprovalModal';
import { PendingApprovalItem } from '@/types/manager';

export default function ManagerApprovalsPage() {
  const [approvals, setApprovals] = useState<PendingApprovalItem[]>([]);
  const [reviewItem, setReviewItem] = useState<PendingApprovalItem | null>(null);
  const [toast, setToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const showToast = (text: string, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => setToast(null), 4500);
  };

  const fetchApprovals = async () => {
    try {
      setIsLoading(true);
      const [dashRes, localRes] = await Promise.all([
        fetch('/api/manager/dashboard', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/items/local-requests', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
      ]);

      const list: PendingApprovalItem[] =
        dashRes?.success && Array.isArray(dashRes?.data?.approvals)
          ? [...dashRes.data.approvals]
          : [];

      // Include pending Local Item (LOC-) requests submitted by Staff
      const localReqs = Array.isArray(localRes?.data?.requests) ? localRes.data.requests : [];
      for (const lr of localReqs) {
        if (lr.status === 'Pending') {
          list.push({
            id: lr.id,
            documentId: lr.temp_code,
            type: 'Local Item' as any,
            title: `Local Item Request: ${lr.name}`,
            itemSummary: `${lr.temp_code} • ${lr.name} (${lr.unit || 'ea'})`,
            requestedBy: lr.requested_by_name || 'Warehouse Staff',
            department: 'Catalog / Local Item',
            urgency: 'Normal',
            timestamp: lr.created_at ? new Date(lr.created_at).toLocaleDateString() : 'Recently',
            warehouse: lr.warehouse_name || 'Assigned Facility',
            quantity: 1,
            unit: lr.unit || 'ea',
            estimatedValue: 0,
            reason: lr.description || 'Item has no D365 number yet (LOC-).',
            status: 'Pending',
          });
        }
      }

      setApprovals(list);
    } catch (e) {
      console.error('Failed to fetch pending approvals:', e);
      showToast('Failed to load approvals queue.', true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchApprovals();
  }, []);

  const handleApprove = async (id: string) => {
    const item = approvals.find((a) => a.id === id);
    if (!item) return;

    try {
      let res: Response | null = null;
      if (item.type === 'Stock Request') {
        res = await fetch('/api/requests', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.documentId || id, action: 'approve' }),
        });
      } else if (item.type === 'Transfer') {
        res = await fetch('/api/transfers', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.documentId || id, action: 'approve' }),
        });
      } else if (item.type === 'Stock Adjustment') {
        res = await fetch('/api/adjustments', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.documentId || id, status: 'Approved' }),
        });
      } else if (item.type === 'Local Purchase') {
        res = await fetch('/api/staff/local-purchases', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.documentId || id, status: 'Approved' }),
        });
      } else if ((item.type as string) === 'Local Item') {
        res = await fetch('/api/items/local-requests', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestId: id, action: 'approve' }),
        });
      }

      if (res) {
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.success === false) {
          showToast(json.message || 'Authorization failed.', true);
          return;
        }
      }

      setApprovals((prev) => prev.filter((a) => a.id !== id));
      showToast(`Authorized ${item.type} [${item.documentId}].`);
      fetchApprovals();
    } catch {
      showToast('Failed to record authorization.', true);
    }
  };

  const handleReject = async (id: string, reason?: string) => {
    const item = approvals.find((a) => a.id === id);
    if (!item) return;

    const finalReason = (reason || '').trim() || 'Denied by Inventory Manager';

    try {
      let res: Response | null = null;
      if (item.type === 'Stock Request') {
        res = await fetch('/api/requests', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.documentId || id, action: 'reject', reason: finalReason }),
        });
      } else if (item.type === 'Transfer') {
        res = await fetch('/api/transfers', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.documentId || id, action: 'reject', reason: finalReason }),
        });
      } else if (item.type === 'Stock Adjustment') {
        res = await fetch('/api/adjustments', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.documentId || id, status: 'Rejected', reason: finalReason }),
        });
      } else if (item.type === 'Local Purchase') {
        res = await fetch('/api/staff/local-purchases', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: item.documentId || id, status: 'Rejected', reason: finalReason }),
        });
      } else if ((item.type as string) === 'Local Item') {
        res = await fetch('/api/items/local-requests', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ requestId: id, action: 'reject', rejectionReason: finalReason }),
        });
      }

      if (res) {
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.success === false) {
          showToast(json.message || 'Rejection failed.', true);
          return;
        }
      }

      setApprovals((prev) => prev.filter((a) => a.id !== id));
      showToast(`Rejected ${item.type} [${item.documentId}]: ${finalReason}`);
      fetchApprovals();
    } catch {
      showToast('Failed to update status.', true);
    }
  };

  return (
    <div className="space-y-6 pb-12 max-w-7xl mx-auto">
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-xl text-xs border animate-in slide-in-from-top-4 duration-200 ${
            toast.isError
              ? 'bg-rose-950 text-rose-100 border-rose-800'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.isError ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500 flex items-center justify-center text-white shadow-xs">
            <ClipboardCheck className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Manager Approvals Center
            </h1>
            <p className="text-xs text-slate-500">
              Sign-off on stock requests (including DG check-outs), transfers, local purchases, adjustments, and LOC- items
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <Link
            href="/manager"
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Dashboard</span>
          </Link>
          <button
            type="button"
            onClick={fetchApprovals}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-xs transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#008a90]' : ''}`} />
            <span>Refresh Queue ({approvals.length})</span>
          </button>
        </div>
      </div>

      {/* Quick Links to Dedicated Manager Queues */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <Link
          href="/manager/requests"
          className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 hover:border-[#008a90] transition-colors"
        >
          <FileCheck className="w-4 h-4 text-[#008a90]" />
          <span className="font-semibold text-slate-800">Stock Requests</span>
        </Link>
        <Link
          href="/manager/transfers"
          className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 hover:border-[#008a90] transition-colors"
        >
          <ArrowLeftRight className="w-4 h-4 text-purple-600" />
          <span className="font-semibold text-slate-800">Transfers</span>
        </Link>
        <Link
          href="/manager/adjustments"
          className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 hover:border-[#008a90] transition-colors"
        >
          <SlidersHorizontal className="w-4 h-4 text-amber-600" />
          <span className="font-semibold text-slate-800">Adjustments</span>
        </Link>
        <Link
          href="/manager/purchases"
          className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 hover:border-[#008a90] transition-colors"
        >
          <Receipt className="w-4 h-4 text-sky-600" />
          <span className="font-semibold text-slate-800">Local Purchases</span>
        </Link>
      </div>

      <PendingApprovalsQueue
        approvals={approvals}
        onApprove={handleApprove}
        onReject={handleReject}
        onReview={(item) => setReviewItem(item)}
      />

      <ReviewApprovalModal
        isOpen={Boolean(reviewItem)}
        onClose={() => setReviewItem(null)}
        item={reviewItem}
        onApprove={handleApprove}
        onReject={handleReject}
      />
    </div>
  );
}
