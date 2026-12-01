// filepath: app/manager/purchases/page.tsx
'use client';

/**
 * @file app/manager/purchases/page.tsx
 * @description Local Purchases & Emergency Direct Buys for VISTA Inventory Manager.
 * Real-time connection to /api/staff/local-purchases. Zero static mock arrays.
 */

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import {
  Receipt,
  CheckCircle2,
  Download,
  Search,
  RefreshCw,
  Building2,
  Plus,
  X,
  AlertTriangle,
  ArrowLeft,
  Layers,
  ClipboardCheck,
  Truck,
  XCircle,
} from 'lucide-react';

interface LocalPurchase {
  id: string;
  invoice_number: string;
  warehouse_name: string;
  vendor_name: string;
  item_description: string;
  quantity: number;
  unit: string;
  amount: number;
  payment_mode: string;
  reason: string;
  recorded_by_name: string;
  approved_by_name?: string | null;
  status: 'Pending' | 'Approved' | 'Delivered' | 'Rejected';
  created_at: string;
}

export default function ManagerPurchasesPage() {
  const [purchases, setPurchases] = useState<LocalPurchase[]>([]);
  const [assignedWarehouseName, setAssignedWarehouseName] = useState('');
  const [isUnassigned, setIsUnassigned] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // New Local Purchase modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [vendorName, setVendorName] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [unit, setUnit] = useState('Box');
  const [amount, setAmount] = useState(0);
  const [paymentMode, setPaymentMode] = useState('Petty Cash');
  const [reason, setReason] = useState('Emergency local replenishment');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const fetchPurchases = async () => {
    try {
      setIsLoading(true);
      const [meRes, purRes] = await Promise.all([
        fetch('/api/auth/me', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/staff/local-purchases', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
      ]);
      if (meRes?.authenticated) {
        if (meRes.warehouseName) setAssignedWarehouseName(meRes.warehouseName);
        setIsUnassigned(Boolean(meRes.isUnassigned));
      }
      if (purRes?.success && Array.isArray(purRes.data)) {
        setPurchases(purRes.data);
      }
    } catch (e) {
      console.error('Failed to load local purchases:', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPurchases();
  }, []);

  const handleStatusUpdate = async (
    id: string,
    invoiceNo: string,
    status: 'Approved' | 'Delivered' | 'Rejected'
  ) => {
    try {
      const res = await fetch('/api/staff/local-purchases', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(
          status === 'Approved'
            ? `Authorized local purchase [${invoiceNo}].`
            : status === 'Delivered'
            ? `Marked [${invoiceNo}] as Delivered.`
            : `Rejected local purchase [${invoiceNo}].`
        );
        await fetchPurchases();
      } else {
        showToast(json.message || 'Failed to update purchase status.');
      }
    } catch {
      showToast('Failed to update purchase status.');
    }
  };

  const handleCreatePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      const res = await fetch('/api/staff/local-purchases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vendorName,
          itemDescription,
          quantity: Math.max(1, Number(quantity) || 1),
          unit,
          amount: Math.max(0, Number(amount) || 0),
          paymentMode,
          reason,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        showToast(`Logged local purchase [${json.invoiceNumber || 'LOC'}].`);
        setIsModalOpen(false);
        setVendorName('');
        setItemDescription('');
        setQuantity(1);
        setAmount(0);
        await fetchPurchases();
      } else {
        showToast(json.message || 'Failed to log local purchase.');
      }
    } catch {
      showToast('Network error logging local purchase.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExportCSV = () => {
    const headers = ['PO / Invoice #', 'Vendor', 'Item Description', 'Quantity', 'Amount ($)', 'Payment Mode', 'Requisitioner', 'Facility', 'Reason', 'Status', 'Date'];
    const rows = filtered.map((p) => [
      p.invoice_number,
      `"${p.vendor_name}"`,
      `"${p.item_description}"`,
      `${p.quantity} ${p.unit}`,
      p.amount,
      p.payment_mode,
      `"${p.recorded_by_name}"`,
      `"${p.warehouse_name || 'Assigned Facility'}"`,
      `"${p.reason.replace(/"/g, '""')}"`,
      p.status,
      new Date(p.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encoded = encodeURI(csvContent);
    const link = document.createElement('a');
    link.href = encoded;
    link.download = `FIM-Local-Purchases-${Date.now()}.csv`;
    link.click();
    showToast('Exported local purchase ledger.');
  };

  const filtered = useMemo(() => {
    return purchases.filter((p) => {
      const matchStatus = statusFilter === 'All' || p.status === statusFilter;
      const q = search.toLowerCase();
      const matchSearch =
        p.invoice_number.toLowerCase().includes(q) ||
        p.vendor_name.toLowerCase().includes(q) ||
        p.item_description.toLowerCase().includes(q) ||
        p.recorded_by_name.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [purchases, statusFilter, search]);

  const pendingCount = purchases.filter((p) => p.status === 'Pending').length;
  const approvedCount = purchases.filter((p) => p.status === 'Approved' || p.status === 'Delivered').length;
  const totalSpend = purchases
    .filter((p) => p.status !== 'Rejected')
    .reduce((acc, p) => acc + (Number(p.amount) || 0), 0);

  return (
    <div className="space-y-6 pb-12">
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2.5 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl text-xs border border-slate-700 animate-in slide-in-from-top-4 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200/90 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-teal-600 flex items-center justify-center text-white shadow-xs">
            <Receipt className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                Local Purchases &amp; Emergency Direct Buys
              </h1>
              {assignedWarehouseName && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#008a90] bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200">
                  <Building2 className="w-3 h-3" />
                  {assignedWarehouseName}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Manager authorization for emergency spot orders and local field requisitions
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
            type="button"
            onClick={fetchPurchases}
            className="p-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#008a90]' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#008a90]" />
            <span>Export</span>
          </button>
          <button
            type="button"
            disabled={isUnassigned}
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#008a90] hover:bg-[#00747a] disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Log Purchase</span>
          </button>
        </div>
      </div>

      {isUnassigned && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>Your manager account is not assigned to a warehouse facility yet. Contact an Administrator to assign a warehouse.</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white p-4 border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Requisitions</p>
          <p className="text-2xl font-black text-[#0a2540] mt-1 font-mono">{purchases.length}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-semibold text-amber-600 uppercase tracking-wider">Pending Approval</p>
          <p className="text-2xl font-black text-amber-700 mt-1 font-mono">{pendingCount}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-semibold text-emerald-600 uppercase tracking-wider">Approved / Delivered</p>
          <p className="text-2xl font-black text-emerald-700 mt-1 font-mono">{approvedCount}</p>
        </div>
        <div className="rounded-2xl bg-white p-4 border border-slate-200/90 shadow-xs">
          <p className="text-[11px] font-semibold text-[#008a90] uppercase tracking-wider">Authorized Spend</p>
          <p className="text-2xl font-black text-[#008a90] mt-1 font-mono">${totalSpend.toLocaleString()}</p>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-center justify-between bg-white p-4 rounded-2xl border border-slate-200/90 shadow-xs">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search PO #, vendor, item, buyer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-[#008a90]/20"
          />
        </div>

        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs font-semibold bg-slate-50 border border-slate-200 text-slate-700 rounded-xl px-3 py-2 outline-none"
          >
            <option value="All">All Statuses</option>
            <option value="Pending">Pending Approval</option>
            <option value="Approved">Approved</option>
            <option value="Delivered">Delivered</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4">PO Number</th>
                <th className="py-2.5 px-4">Item &amp; Quantity</th>
                <th className="py-2.5 px-4">Cost</th>
                <th className="py-2.5 px-4">Vendor</th>
                <th className="py-2.5 px-4">Requisitioner</th>
                <th className="py-2.5 px-4">Date</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    No local purchases found.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/50">
                    <td className="py-3 px-4 font-mono font-bold text-slate-900">{p.invoice_number}</td>
                    <td className="py-3 px-4 font-medium text-slate-800">
                      <div>{p.item_description}</div>
                      <div className="text-[11px] text-slate-400">{p.quantity} {p.unit}</div>
                    </td>
                    <td className="py-3 px-4 font-mono font-bold text-[#008a90]">${p.amount.toLocaleString()}</td>
                    <td className="py-3 px-4 text-slate-600">{p.vendor_name}</td>
                    <td className="py-3 px-4 text-slate-600">{p.recorded_by_name}</td>
                    <td className="py-3 px-4 text-slate-500 font-mono text-[11px]">
                      {new Date(p.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border ${
                          p.status === 'Approved'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : p.status === 'Delivered'
                            ? 'bg-blue-50 text-blue-700 border-blue-200'
                            : p.status === 'Rejected'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        ● {p.status}
                      </span>
                      {p.approved_by_name && (
                        <div className="text-[10px] text-slate-400 mt-0.5">By: {p.approved_by_name}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {p.status === 'Pending' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleStatusUpdate(p.id, p.invoice_number, 'Approved')}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-2xs transition-colors cursor-pointer"
                          >
                            Authorize
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusUpdate(p.id, p.invoice_number, 'Rejected')}
                            className="px-2 py-1 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 font-semibold text-xs transition-colors cursor-pointer inline-flex items-center gap-1"
                          >
                            <XCircle className="w-3 h-3" />
                            <span>Reject</span>
                          </button>
                        </div>
                      ) : p.status === 'Approved' ? (
                        <button
                          type="button"
                          onClick={() => handleStatusUpdate(p.id, p.invoice_number, 'Delivered')}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-2xs transition-colors cursor-pointer inline-flex items-center gap-1"
                        >
                          <Truck className="w-3 h-3" />
                          <span>Mark Delivered</span>
                        </button>
                      ) : (
                        <span className="text-slate-400 font-medium text-xs">Closed</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Local Purchase Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-[#008a90]" />
                <h3 className="font-bold text-base text-[#0a2540]">Log Local Emergency Purchase</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreatePurchase} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Vendor / Supplier Name *</label>
                <input
                  type="text"
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g. Kathmandu MedSupply Pvt Ltd"
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 outline-none focus:border-[#008a90]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Item Description *</label>
                <input
                  type="text"
                  required
                  value={itemDescription}
                  onChange={(e) => setItemDescription(e.target.value)}
                  placeholder="e.g. Sterile IV Cannula 20G"
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 outline-none focus:border-[#008a90]"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Qty *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unit</label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Amount ($) *</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(Number(e.target.value))}
                    className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 font-mono outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Payment Mode</label>
                <select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 outline-none"
                >
                  <option value="Petty Cash">Petty Cash</option>
                  <option value="Corporate Card">Corporate Card</option>
                  <option value="Invoice / Credit">Invoice / Credit</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Justification / Reason *</label>
                <textarea
                  rows={2}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full p-2.5 rounded-xl border border-slate-200 bg-slate-50 outline-none"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-[#008a90] hover:bg-[#00747a] text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Saving...' : 'Log Purchase'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
