'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { SignOutButton } from '@clerk/nextjs';
import { ROLE_NAV, DEFAULT_PERIOD, navPages } from '@/config/dashboard-nav';
import type { DashboardRole } from '@/config/dashboard-access';
import { initials } from '@/lib/dashboard/format';
import { canUseInventory, hanyaOwner } from '@/lib/core/roles';
import ThemeToggle from '@/components/ui/ThemeToggle';
import PeriodFilter from './PeriodFilter';
import {
  IconHome,
  IconRefresh,
  IconSidebar,
  IconMenu,
  IconCaret,
  IconGear,
  IconLogout
} from './icons';


export interface DashboardShellProps {
  role: DashboardRole;
  /** Kepala divisi: boleh melihat menu Target KPI. */
  kepala?: boolean;
  userName: string;
  tfaEnabled?: boolean;
  /** id view aktif — untuk menandai nav-link & breadcrumb. */
  view: string;
  crumb: string;
  /** true bila akun ini juga punya akses Mini App Ops — menampilkan tautan silang. */
  hasOpsAccess?: boolean;
  /** true bila akun ini boleh membuka admin Landing Page (aplikasi terpisah, tab baru). */
  canLandingAdmin?: boolean;
  /** true bila view ini bergrup "dash" (menampilkan page-head). */
  isDash?: boolean;
  period: string;
  from?: string;
  to?: string;
  children: React.ReactNode;
}

export default function DashboardShell({
  role,
  kepala = false,
  userName,
  tfaEnabled,
  view,
  crumb,
  hasOpsAccess,
  canLandingAdmin,
  period,
  from,
  to,
  children
}: DashboardShellProps) {
  const [navOpen, setNavOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const r = ROLE_NAV[role];

  // Filter periode hidup di URL; tiap link navigasi harus membawanya agar tidak reset ke default.
  const qs = (() => {
    const q = new URLSearchParams();
    if (period && period !== DEFAULT_PERIOD) q.set('period', period);
    if (period === 'Custom') {
      if (from) q.set('from', from);
      if (to) q.set('to', to);
    }
    const s = q.toString();
    return s ? `?${s}` : '';
  })();
  const href = (id: string) => (id === 'overview' ? '/dashboard' : `/dashboard/${id}`) + qs;

  const navItem = (p: { id: string; label: string; group: string }) => (
    <Link
      key={p.id}
      href={href(p.id)}
      className={`nav-link ${p.id === view ? 'is-active' : ''}`}
      data-page={p.id}
      onClick={() => setNavOpen(false)}
    >
      {p.group === 'dash' ? <span className="ico round" /> : <span className="caret"><IconCaret /></span>}
      {p.label}
    </Link>
  );

  const halaman = navPages(role, kepala);
  const dashItems = halaman.filter((p) => p.group === 'dash');
  const pageItems = halaman.filter((p) => p.group === 'page');

  return (
    <div className={`app${navOpen ? ' nav-open' : ''}${sidebarHidden ? ' sidebar-collapsed' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand__logo">
            <IconHome />
          </span>
          <span className="brand__name">{r.sidebarName}</span>
        </div>

        <PeriodFilter period={period} from={from} to={to} />

        <div className="side-section">
          <div className="side-section__title">Dashboards</div>
          {dashItems.map(navItem)}
        </div>
        <div className="side-section">
          <div className="side-section__title">Pages</div>
          {pageItems.map(navItem)}
        </div>

        {/* Navigasi silang (§9 Fase 5.2) — hanya muncul bila akun ini memang
            punya akses sisi lain, supaya tidak menawarkan pintu yang terkunci. */}
        {(hasOpsAccess || canLandingAdmin || hanyaOwner(role)) && (
          <div className="side-section">
            <div className="side-section__title">Aplikasi Lain</div>
            {hasOpsAccess && (
              <a className="nav-link" href="/ops">
                <span className="caret">
                  <IconCaret />
                </span>
                Mini App Ops
              </a>
            )}
            {/* Inventory Stock: hanya untuk role yang memang mengelola stok */}
            {hasOpsAccess && canUseInventory(role) && (
              <a className="nav-link" href="/inventory">
                <span className="caret">
                  <IconCaret />
                </span>
                Inventory Stock
              </a>
            )}
            {hanyaOwner(role) && (
              <a className="nav-link" href="/bi">
                <span className="caret">
                  <IconCaret />
                </span>
                Business Analytics
              </a>
            )}
            {/* Setting Landing Page: aplikasi terpisah, dibuka di tab baru dan masuk otomatis lewat tiket SSO. */}
            {canLandingAdmin && (
              <a className="nav-link" href="/api/ops/landing-admin/masuk" target="_blank" rel="noopener noreferrer">
                <span className="caret">
                  <IconCaret />
                </span>
                Setting Landing Page
              </a>
            )}
          </div>
        )}

        <div className="side-user">
          <span className="avatar">{initials(userName || r.label)}</span>
          <div className="side-user__meta">
            <b>{userName || r.label}</b>
            <small>
               {role}
              {tfaEnabled ? ' · 2FA' : ''}
            </small>
          </div>
          <Link href={`/dashboard/akun${qs}`} className="side-logout" id="securityBtn" aria-label="Akun & Keamanan" title="Akun & Keamanan">
            <IconGear />
          </Link>
          <SignOutButton redirectUrl="/login">
            <button className="side-logout" id="logoutBtn" aria-label="Keluar" title="Keluar">
              <IconLogout />
            </button>
          </SignOutButton>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <button className="topbar__icon menu-toggle" id="menuToggle" aria-label="Menu" onClick={() => setNavOpen((o) => !o)}>
            <IconMenu />
          </button>
          <button
            className="topbar__icon"
            id="sidebarToggle"
            aria-label="Sembunyikan sidebar"
            title="Sembunyikan/Tampilkan sidebar"
            onClick={() => setSidebarHidden((h) => !h)}
          >
            <IconSidebar />
          </button>

          <nav className="crumbs">
            <span>Dashboards</span>
            <span className="sep">/</span>
            <span className="cur">{crumb}</span>
          </nav>

          <div className="topbar__right">
            <ThemeToggle />
            <button
              className="topbar__icon"
              id="refreshBtn"
              aria-label="Refresh"
              title="Muat ulang data"
              onClick={() => window.location.reload()}
            >
              <IconRefresh />
            </button>
          </div>
        </header>

        <main className="content">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${view}::${period}`}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.22, 0.61, 0.36, 1] }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* scrim drawer mobile — verbatim dari app.js */}
      <div id="scrim" className="scrim" onClick={() => setNavOpen(false)} />
    </div>
  );
}
