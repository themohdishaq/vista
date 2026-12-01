// filepath: components/manager/layout/ManagerTopbar.tsx
'use client';

/**
 * @file components/manager/layout/ManagerTopbar.tsx
 * @description Clean Topbar for the VISTA Inventory Manager role.
 */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Menu, Building2 } from 'lucide-react';

interface ManagerTopbarProps {
  onOpenMobileSidebar: () => void;
  selectedWarehouse: string;
  onOpenQuickAction?: (actionKey: string) => void;
}

export function ManagerTopbar({
  onOpenMobileSidebar,
  selectedWarehouse,
}: ManagerTopbarProps) {
  const [userName, setUserName] = useState('Inventory Manager');

  useEffect(() => {
    let mounted = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (mounted && data?.authenticated && data?.user?.name) {
          setUserName(data.user.name);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const initials = userName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8 shadow-2xs">
      {/* Left: Mobile Toggle & Facility Indicator */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="hidden sm:flex items-center gap-2 rounded-xl bg-slate-50 border border-slate-200/80 px-3 py-1.5 text-xs font-semibold text-slate-700">
          <Building2 className="h-3.5 w-3.5 text-[#008a90]" />
          <span>{selectedWarehouse || 'Assigned Warehouse'}</span>
        </div>
      </div>

      {/* Right: Manager Profile */}
      <Link
        href="/manager/settings"
        className="flex items-center gap-3 pl-2 group hover:opacity-85 transition-opacity"
        title="Manager Settings & Profile"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#008a90] font-mono text-xs font-bold text-white shadow-xs ring-2 ring-teal-50 group-hover:scale-105 transition-transform">
          {initials || 'IM'}
        </div>
        <div className="hidden sm:flex flex-col text-left">
          <span className="text-xs font-bold text-[#0a2540] leading-tight group-hover:text-[#008a90] transition-colors">
            {userName}
          </span>
          <span className="text-[11px] text-slate-400 leading-tight">
            Inventory Manager
          </span>
        </div>
      </Link>
    </header>
  );
}
