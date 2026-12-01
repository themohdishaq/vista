// filepath: app/admin/returns/page.tsx
'use client';

/**
 * @file app/admin/returns/page.tsx
 * @description Master Returns & Consumption Screen for VISTA Portal.
 * Matches the uploaded design specification:
 * - Top header with circular return icon, title, subtitle, date picker (Apr 1 – Apr 30, 2025),
 *   warehouse selector (All Warehouses), Export, Refresh, and "+ Record Transaction" action buttons.
 * - Row 1: 4 KPI Cards (Total Returns 48, Total Consumption 1,240, Return Value $12,480, Consumption Value $48,920).
 * - Row 2: 2 Visualizations:
 *   - Donut Chart: Returns by Reason (Damaged 37.5%, Expired 29.2%, Duplicate 18.8%, Other 14.6%)
 *   - Area Chart: Consumption Trend vs. Returns across April 2025
 * - Row 3: Split Table & Inspector Layout:
 *   - Filterable & sortable Returns & Consumption Table
 *   - Return / Consumption Details Inspector Card with RMA details, item table, approval sign-off, and real PDF download
 * - Modals: NewReturnModal, NewConsumptionModal, and ReturnAuditTrailModal
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  RotateCcw,
  Calendar,
  ChevronDown,
  Building2,
  Download,
  RefreshCw,
  Plus,
  CheckCircle2,
  TrendingDown,
  FileSpreadsheet,
} from 'lucide-react';

import { ReturnsStatGrid } from '@/components/admin/returns/ReturnsStatGrid';
import { ReturnsByReasonChart } from '@/components/admin/returns/ReturnsByReasonChart';
import { ConsumptionTrendChart } from '@/components/admin/returns/ConsumptionTrendChart';
import { ReturnsTable } from '@/components/admin/returns/ReturnsTable';
import { ReturnDetailsCard } from '@/components/admin/returns/ReturnDetailsCard';
import { NewReturnModal } from '@/components/admin/returns/NewReturnModal';
import { NewConsumptionModal } from '@/components/admin/returns/NewConsumptionModal';
import { ReturnAuditTrailModal } from '@/components/admin/returns/ReturnAuditTrailModal';

import { ReturnRecord } from '@/types/returns';

export default function ReturnsPage() {
  const [dateRange, setDateRange] = useState('Last 30 Days');
  const [selectedWarehouse, setSelectedWarehouse] = useState('All Warehouses');
  const [liveWarehouses, setLiveWarehouses] = useState<string[]>([]);
  const [records, setRecords] = useState<ReturnRecord[]>([]);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  const loadReturnsAndConsumption = async () => {
    try {
      const [retRes, movRes, whRes] = await Promise.all([
        fetch('/api/returns', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/movements?limit=100', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
        fetch('/api/warehouses', { cache: 'no-store' }).then((r) => r.json()).catch(() => ({})),
      ]);

      if (whRes?.success && Array.isArray(whRes.data)) {
        setLiveWarehouses(whRes.data.map((w: any) => w.name).filter(Boolean));
      }

      const combined: ReturnRecord[] = [];

      // 1. Map live Returns & Quarantine records from /api/returns
      if (retRes?.success && Array.isArray(retRes.data)) {
        for (const r of retRes.data) {
          const reasonLower = `${r.type || ''} ${r.condition || ''} ${r.reason || ''}`.toLowerCase();
          let mappedReason: ReturnRecord['reason'] = 'Other';
          if (reasonLower.includes('damag') || r.type === 'Damaged Quarantine') mappedReason = 'Damaged';
          else if (reasonLower.includes('expir') || r.type === 'Expired Write-off') mappedReason = 'Expired';
          else if (reasonLower.includes('duplic')) mappedReason = 'Duplicate';

          const mappedStatus: ReturnRecord['status'] =
            r.status === 'Restocked'
              ? 'Approved'
              : r.status === 'Quarantined for Disposal'
              ? 'Completed'
              : r.status === 'Rejected'
              ? 'Rejected'
              : 'Pending';

          const formattedAuthDate = r.authorizedAt
            ? new Date(r.authorizedAt).toLocaleString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })
            : r.status === 'Pending Manager Authorization'
            ? 'Pending'
            : r.reportedDate;

          const actorName = r.reportedBy || 'Staff Specialist';
          const approverName =
            r.authorizedBy ||
            (r.status === 'Pending Manager Authorization' ? 'Pending Manager Review' : 'Warehouse Manager');

          combined.push({
            id: r.id,
            documentId: r.docNo,
            dateTime: r.reportedDate,
            type: 'Return',
            reason: mappedReason,
            itemName: r.itemName,
            itemCode: r.itemCode,
            quantity: Number(r.quantity) || 0,
            unit: r.unit || 'Units',
            warehouse: r.warehouse || 'Assigned Warehouse',
            location: r.origin || 'Field / Ward Origin',
            reference: `${r.docNo}${r.batchNumber ? ` (${r.batchNumber})` : ''}`,
            remarks: r.dispositionNotes ? `${r.reason} — ${r.dispositionNotes}` : r.reason || 'Return logged.',
            status: mappedStatus,
            requestedBy: actorName,
            reviewedBy: approverName,
            approvedBy: approverName,
            approvalDate: formattedAuthDate,
            documentName: 'Return_Authorization_Voucher.pdf',
            estimatedValue: Number(r.estimatedValue) || 0,
            timeline: [
              {
                step: `${r.type || 'Return'} Logged`,
                time: r.reportedDate,
                actor: actorName,
                role: 'Reporter',
                completed: true,
                notes: r.reason,
              },
              {
                step:
                  r.status === 'Pending Manager Authorization'
                    ? 'Awaiting Manager Authorization'
                    : `Manager Disposition: ${r.status}`,
                time: formattedAuthDate,
                actor: approverName,
                role: 'Warehouse Manager',
                completed: r.status !== 'Pending Manager Authorization',
                notes:
                  r.dispositionNotes ||
                  (r.status === 'Pending Manager Authorization'
                    ? 'Awaiting manager inspection & restock/condemn decision.'
                    : 'Disposition completed.'),
              },
            ],
          });
        }
      }

      // 2. Map Consumption movements (ISSUE / ADJUSTMENT) from /api/movements
      if (movRes?.success && Array.isArray(movRes.data)) {
        for (const m of movRes.data) {
          if (m.type !== 'Issue' && m.type !== 'Adjustment') continue;

          const notesLower = (m.notes || '').toLowerCase();
          let mappedReason: ReturnRecord['reason'] = 'Usage';
          if (notesLower.includes('damag')) mappedReason = 'Damaged';
          else if (notesLower.includes('expir')) mappedReason = 'Expired';

          const docId =
            m.reference && m.reference !== '--'
              ? m.reference
              : `CS-${String(m.id).slice(0, 8).toUpperCase()}`;
          const qty = Math.abs(Number(m.quantity) || 0);
          const actorName = m.performedBy || 'Staff Specialist';

          combined.push({
            id: m.id,
            documentId: docId,
            dateTime: m.dateTime,
            type: 'Consumption',
            reason: mappedReason,
            itemName: m.itemName,
            itemCode: m.itemCode,
            quantity: qty,
            unit: 'Units',
            warehouse: m.warehouse || 'Assigned Warehouse',
            location: m.location || 'General Bay',
            reference: `${docId}${m.batchNumber ? ` (${m.batchNumber})` : ''}`,
            remarks: m.notes || 'Operational consumption / ward issue.',
            status: 'Completed',
            requestedBy: actorName,
            reviewedBy: actorName,
            approvedBy: 'Auto-Authorized Issue',
            approvalDate: m.dateTime,
            documentName: 'Consumption_Issue_Voucher.pdf',
            estimatedValue: qty * 15,
            timeline: [
              {
                step: 'Consumption / Stock Issue Recorded',
                time: m.dateTime,
                actor: actorName,
                role: 'Floor Specialist',
                completed: true,
                notes: m.notes || 'Dispensed from assigned warehouse bin.',
              },
            ],
          });
        }
      }

      setRecords(combined);
      if (combined.length > 0) {
        setSelectedRecordId((prev) =>
          prev && combined.some((r) => r.id === prev) ? prev : combined[0].id
        );
      }
    } catch (err) {
      console.error('Failed to load returns records:', err);
    }
  };

  useEffect(() => {
    loadReturnsAndConsumption();
  }, []);

  // Modals state
  const [isReturnModalOpen, setIsReturnModalOpen] = useState(false);
  const [isConsumptionModalOpen, setIsConsumptionModalOpen] = useState(false);
  const [auditTrailTarget, setAuditTrailTarget] = useState<ReturnRecord | null>(null);

  // Dropdown states
  const [isDateOpen, setIsDateOpen] = useState(false);
  const [isWarehouseOpen, setIsWarehouseOpen] = useState(false);
  const [isNewMenuOpen, setIsNewMenuOpen] = useState(false);

  // Toast notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Currently selected record for inspector card
  const selectedRecord = useMemo(() => {
    return records.find((r) => r.id === selectedRecordId) || null;
  }, [records, selectedRecordId]);

  // Dynamic KPI calculation based on live records
  const dynamicKpiData = useMemo(() => {
    const returnsList = records.filter((r) => r.type === 'Return');
    const consumptionList = records.filter((r) => r.type === 'Consumption');

    const totalReturnsCount = returnsList.length;
    const totalConsumptionUnits = consumptionList.reduce((acc, r) => acc + r.quantity, 0);
    const totalReturnValue = returnsList.reduce((acc, r) => acc + r.estimatedValue, 0);
    const totalConsumptionValue = consumptionList.reduce((acc, r) => acc + r.estimatedValue, 0);

    return {
      totalReturns: {
        value: totalReturnsCount.toString(),
        label: 'Total Returns',
        change: '+0.0%',
        isPositive: true,
        sparkline: [totalReturnsCount, totalReturnsCount, totalReturnsCount],
      },
      totalConsumption: {
        value: totalConsumptionUnits.toLocaleString(),
        label: 'Total Consumption',
        change: '+0.0%',
        isPositive: true,
        sparkline: [totalConsumptionUnits, totalConsumptionUnits, totalConsumptionUnits],
      },
      returnValue: {
        value: `$${totalReturnValue.toLocaleString()}`,
        label: 'Return Value',
        change: '+0.0%',
        isPositive: true,
        sparkline: [totalReturnValue, totalReturnValue, totalReturnValue],
      },
      consumptionValue: {
        value: `$${totalConsumptionValue.toLocaleString()}`,
        label: 'Consumption Value',
        change: '+0.0%',
        isPositive: true,
        sparkline: [totalConsumptionValue, totalConsumptionValue, totalConsumptionValue],
      },
    };
  }, [records]);

  // Handler for adding a new return record
  const handleAddReturn = (newRecord: ReturnRecord) => {
    setRecords((prev) => [newRecord, ...prev]);
    setSelectedRecordId(newRecord.id);
    showToast(`Return record ${newRecord.documentId} logged successfully.`);
  };

  // Handler for adding a new consumption record
  const handleAddConsumption = (newRecord: ReturnRecord) => {
    setRecords((prev) => [newRecord, ...prev]);
    setSelectedRecordId(newRecord.id);
    showToast(`Consumption entry ${newRecord.documentId} recorded successfully.`);
  };

  // Master CSV export
  const handleExportCSV = () => {
    const headers = [
      'Document ID',
      'Date & Time',
      'Type',
      'Reason',
      'Item Name',
      'Item Code',
      'Quantity',
      'Unit',
      'Warehouse',
      'Location',
      'Reference',
      'Remarks',
      'Status',
      'Requested By',
      'Reviewed By',
      'Approved By',
      'Estimated Value',
    ];

    const rows = records.map((r) => [
      `"${r.documentId}"`,
      `"${r.dateTime}"`,
      `"${r.type}"`,
      `"${r.reason}"`,
      `"${r.itemName}"`,
      `"${r.itemCode}"`,
      r.quantity,
      `"${r.unit}"`,
      `"${r.warehouse}"`,
      `"${r.location}"`,
      `"${r.reference}"`,
      `"${r.remarks.replace(/"/g, '""')}"`,
      `"${r.status}"`,
      `"${r.requestedBy}"`,
      `"${r.reviewedBy}"`,
      `"${r.approvedBy}"`,
      `"$${r.estimatedValue}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `FIM_Returns_Consumption_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast('Returns & Consumption log exported to CSV.');
  };

  const handleRefresh = async () => {
    await loadReturnsAndConsumption();
    showToast('Inventory returns and consumption records refreshed.');
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 flex items-center gap-2.5 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-xl text-xs border border-slate-700 animate-in slide-in-from-top-4 duration-200">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Header Block matching design */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Left: Icon & Title */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#008a90] flex items-center justify-center text-white shadow-xs">
            <RotateCcw className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Returns &amp; Consumption
            </h1>
            <p className="text-xs text-slate-500">
              Track returns and consumption activities across the organization.
            </p>
          </div>
        </div>

        {/* Right: Controls & Action Buttons */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Date Range Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                setIsDateOpen(!isDateOpen);
                setIsWarehouseOpen(false);
                setIsNewMenuOpen(false);
              }}
              className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 shadow-2xs transition-colors"
            >
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              <span>{dateRange}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>
            {isDateOpen && (
              <div className="absolute right-0 mt-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-lg z-20 py-1 text-xs">
                {['Apr 1 – Apr 30, 2025', 'Last 7 Days', 'Last 30 Days', 'Last 90 Days', 'Year to Date'].map(
                  (range) => (
                    <button
                      key={range}
                      onClick={() => {
                        setDateRange(range);
                        setIsDateOpen(false);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-slate-700 font-medium"
                    >
                      {range}
                    </button>
                  )
                )}
              </div>
            )}
          </div>

          {/* Warehouse Filter Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                setIsWarehouseOpen(!isWarehouseOpen);
                setIsDateOpen(false);
                setIsNewMenuOpen(false);
              }}
              className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 shadow-2xs transition-colors"
            >
              <Building2 className="w-3.5 h-3.5 text-slate-400" />
              <span>{selectedWarehouse}</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            </button>
            {isWarehouseOpen && (
              <div className="absolute right-0 mt-1.5 w-48 bg-white border border-slate-200 rounded-xl shadow-lg z-20 py-1 text-xs">
                {['All Warehouses', ...liveWarehouses].map(
                  (wh) => (
                    <button
                      key={wh}
                      onClick={() => {
                        setSelectedWarehouse(wh);
                        setIsWarehouseOpen(false);
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-slate-50 text-slate-700 font-medium"
                    >
                      {wh}
                    </button>
                  )
                )}
              </div>
            )}
          </div>

          {/* Export Button */}
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 shadow-2xs transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export</span>
          </button>

          {/* Refresh Button */}
          <button
            onClick={handleRefresh}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 shadow-2xs transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
            <span>Refresh</span>
          </button>

          {/* New Transaction Dropdown */}
          <div className="relative">
            <button
              onClick={() => {
                setIsNewMenuOpen(!isNewMenuOpen);
                setIsDateOpen(false);
                setIsWarehouseOpen(false);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#008a90] hover:bg-[#00747a] rounded-xl shadow-xs transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record</span>
              <ChevronDown className="w-3 h-3 ml-0.5" />
            </button>
            {isNewMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-52 bg-white border border-slate-200 rounded-xl shadow-xl z-20 py-1.5 text-xs animate-in fade-in duration-100">
                <button
                  onClick={() => {
                    setIsReturnModalOpen(true);
                    setIsNewMenuOpen(false);
                  }}
                  className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-slate-700 flex items-center gap-2"
                >
                  <RotateCcw className="w-4 h-4 text-blue-600" />
                  <div>
                    <p className="font-semibold text-slate-800">Record Stock Return</p>
                    <p className="text-[10px] text-slate-400">Damaged, expired, or RMA</p>
                  </div>
                </button>
                <div className="border-t border-slate-100 my-1" />
                <button
                  onClick={() => {
                    setIsConsumptionModalOpen(true);
                    setIsNewMenuOpen(false);
                  }}
                  className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-slate-700 flex items-center gap-2"
                >
                  <TrendingDown className="w-4 h-4 text-emerald-600" />
                  <div>
                    <p className="font-semibold text-slate-800">Record Consumption</p>
                    <p className="text-[10px] text-slate-400">Internal field/operational usage</p>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Row 1: 4 KPI Cards */}
      <ReturnsStatGrid data={dynamicKpiData} />

      {/* Row 2: 2 Visualization Cards */}
      <ReturnsByReasonChart records={records} />


      {/* Row 3: Split Table and Inspector Layout */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Column: Filterable & Sortable Table */}
        <div className={selectedRecord ? 'xl:col-span-8' : 'xl:col-span-12'}>
          <ReturnsTable
            records={
              selectedWarehouse === 'All Warehouses'
                ? records
                : records.filter((r) => r.warehouse === selectedWarehouse)
            }
            selectedRecord={selectedRecord}
            onSelectRecord={(rec) => setSelectedRecordId(rec.id)}
          />
        </div>

        {/* Right Column: Return / Consumption Details Inspector Card */}
        {selectedRecord && (
          <div className="xl:col-span-4 animate-in fade-in duration-200">
            <ReturnDetailsCard
              record={selectedRecord}
              onClose={() => setSelectedRecordId(null)}
              onViewAuditTrail={(rec) => setAuditTrailTarget(rec)}
              onPrint={(rec) => {
                showToast(`Printing voucher for ${rec.documentId}...`);
                window.print();
              }}
            />
          </div>
        )}
      </div>

      {/* Modals */}
      <NewReturnModal
        isOpen={isReturnModalOpen}
        onClose={() => setIsReturnModalOpen(false)}
        onAddRecord={handleAddReturn}
      />

      <NewConsumptionModal
        isOpen={isConsumptionModalOpen}
        onClose={() => setIsConsumptionModalOpen(false)}
        onAddRecord={handleAddConsumption}
      />

      <ReturnAuditTrailModal
        isOpen={Boolean(auditTrailTarget)}
        onClose={() => setAuditTrailTarget(null)}
        record={auditTrailTarget}
      />
    </div>
  );
}

