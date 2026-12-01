// filepath: components/admin/layout/AdminTopbar.tsx
'use client';

/**
 * @file components/admin/layout/AdminTopbar.tsx
 * @description Clean Admin Topbar for VISTA Portal.
 * Features:
 * - Mobile hamburger trigger for responsive drawer
 * - Role context badge ("Super Admin Workspace")
 * - User avatar pill linking to /admin/settings
 */

import React from 'react';
import Link from 'next/link';
import { Menu, ShieldCheck } from 'lucide-react';

interface AdminTopbarProps {
  onOpenMobileSidebar: () => void;
}

export function AdminTopbar({ onOpenMobileSidebar }: AdminTopbarProps) {
  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
      {/* Left: Mobile Toggle & Workspace Label */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <div className="hidden sm:flex items-center gap-2 rounded-xl bg-teal-50/70 border border-teal-200/70 px-3 py-1.5 text-xs font-semibold text-[#008a90]">
          <ShieldCheck className="h-4 w-4" />
          <span>Super Admin Control Center</span>
        </div>
      </div>

      {/* Right: User Profile */}
      <div className="flex items-center gap-4">
        <Link
          href="/admin/settings"
          className="flex items-center gap-3 pl-2 group hover:opacity-85 transition-opacity"
          title="Admin Settings & Profile"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#073b4c] font-mono text-xs font-bold text-white shadow-sm ring-2 ring-slate-100 group-hover:scale-105 transition-transform">
            AD
          </div>
          <div className="hidden sm:flex flex-col text-left">
            <span className="text-xs font-bold text-[#0a2540] leading-tight group-hover:text-[#008a90] transition-colors">
              Administrator
            </span>
            <span className="text-[11px] text-slate-400 leading-tight">
              Settings &amp; Profile
            </span>
          </div>
        </Link>
      </div>
    </header>
  );
}
