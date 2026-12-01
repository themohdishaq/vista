// filepath: components/admin/items/LocalItemsModal.tsx
'use client';

import React, { useState, useEffect } from 'react';
import { X, Link2, Download, CheckCircle2, XCircle, AlertCircle, Tag, Loader2 } from 'lucide-react';

interface LocalItemsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUpdated: (message: string) => void;
}

export function LocalItemsModal({ isOpen, onClose, onUpdated }: LocalItemsModalProps) {
  const [activeTab, setActiveTab] = useState<'local_items' | 'requests'>('local_items');
  const [localItems, setLocalItems] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [d365Inputs, setD365Inputs] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchLocalData = async () => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await fetch('/api/items/local-requests', { cache: 'no-store' });
      const json = await res.json();
      if (json.success && json.data) {
        setLocalItems(json.data.localItems || []);
        setRequests(json.data.requests || []);
      }
    } catch {
      setError('Failed to load local items.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) fetchLocalData();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleExportLocalCsv = () => {
    const header = 'Temp Code,Name,Unit,Batch Number,Subkit,Module,Description\n';
    const rows = localItems
      .map(
        (i) =>
          `"${i.code}","${i.name}","${i.unit}","${i.batch_number || ''}","${i.subkit || ''}","${i.module || ''}","${(i.description || '').replace(/"/g, '""')}"`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `VISTA_Local_Items_For_D365_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleLinkD365 = async (itemId: string) => {
    const d365Code = (d365Inputs[itemId] || '').trim();
    if (!d365Code) {
      setError('Enter the official D365 Item Number first.');
      return;
    }
    try {
      setBusyId(itemId);
      setError(null);
      const res = await fetch('/api/items/local-requests', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'link_d365', localItemId: itemId, d365Code }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || 'Failed to link item.');
        return;
      }
      onUpdated(json.message);
      await fetchLocalData();
    } catch {
      setError('Network error linking item.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewRequest = async (requestId: string, action: 'approve' | 'reject') => {
    let rejectionReason = '';
    if (action === 'reject') {
      rejectionReason = window.prompt('Enter rejection reason (required):') || '';
      if (!rejectionReason.trim()) return;
    }
    try {
      setBusyId(requestId);
      setError(null);
      const res = await fetch('/api/items/local-requests', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, requestId, rejectionReason }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.message || 'Action failed.');
        return;
      }
      onUpdated(json.message);
      await fetchLocalData();
    } catch {
      setError('Network error reviewing request.');
    } finally {
      setBusyId(null);
    }
  };

  const pendingRequests = requests.filter((r) => r.status === 'Pending');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <Tag className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#0a2540]">
                Local Items (LOC-) &amp; D365 Linking
              </h2>
              <p className="text-xs text-slate-500">
                Procedure A5: Track items without a D365 number and link them once official codes arrive.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs & Export */}
        <div className="flex flex-wrap items-center justify-between gap-2 py-3 border-b border-slate-100 text-xs">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('local_items')}
              className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                activeTab === 'local_items' ? 'bg-[#008a90] text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              Unlinked LOC- Items ({localItems.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className={`px-3 py-1.5 rounded-xl font-bold cursor-pointer ${
                activeTab === 'requests' ? 'bg-[#008a90] text-white' : 'bg-slate-100 text-slate-600'
              }`}
            >
              Pending Requests ({pendingRequests.length})
            </button>
          </div>

          {localItems.length > 0 && (
            <button
              type="button"
              onClick={handleExportLocalCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-700 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-[#008a90]" />
              <span>Export LOC- List for D365</span>
            </button>
          )}
        </div>

        {error && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-3 flex-1 overflow-y-auto space-y-2.5 text-xs">
          {isLoading ? (
            <div className="py-12 text-center text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-[#008a90]" />
              Loading local items...
            </div>
          ) : activeTab === 'local_items' ? (
            localItems.length === 0 ? (
              <div className="py-12 text-center text-slate-400">
                All catalog items have official D365 numbers. Target achieved (0 unlinked LOC- items).
              </div>
            ) : (
              localItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 bg-slate-50/50"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                        {item.code}
                      </span>
                      <span className="font-bold text-[#0a2540]">{item.name}</span>
                      <span className="text-slate-400">({item.unit})</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Subkit: {item.subkit || '-'} • Module: {item.module || '-'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={d365Inputs[item.id] || ''}
                      onChange={(e) => setD365Inputs((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      placeholder="Official D365 Code (e.g. CRC-I0009999)"
                      className="w-56 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-mono focus:border-[#008a90] focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => handleLinkD365(item.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#008a90] hover:bg-[#00747a] px-3 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      <span>Link D365</span>
                    </button>
                  </div>
                </div>
              ))
            )
          ) : pendingRequests.length === 0 ? (
            <div className="py-12 text-center text-slate-400">No pending local item requests.</div>
          ) : (
            pendingRequests.map((req) => (
              <div
                key={req.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 p-3.5 bg-slate-50/50"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                      {req.temp_code}
                    </span>
                    <span className="font-bold text-[#0a2540]">{req.name}</span>
                    <span className="text-slate-400">({req.unit})</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Requested by: {req.requested_by_name || 'Staff'} • {req.warehouse_name || 'Facility'}
                    {req.package_code ? ` • Pkg Code: ${req.package_code}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleReviewRequest(req.id, 'approve')}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyId === req.id}
                    onClick={() => handleReviewRequest(req.id, 'reject')}
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-700 cursor-pointer"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
