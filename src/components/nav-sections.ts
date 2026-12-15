import type { LucideIcon } from 'lucide-react';
import {
  DIVISION_GROUPS, NAV_TEMAN_RARA, NAV_PENGATURAN, NAV_PENGHUNI, NAV_RIWAYAT_BAYAR, NAV_LAPORAN_KEUANGAN,
  NAV_CHECKIN, NAV_CHECKOUT, NAV_STATUS_KAMAR, NAV_TAGIHAN, NAV_RISIKO_PERAWATAN, NAV_DRAFT_INFO, NAV_KEUANGAN, moduleIcon
} from './module-icons';

export interface NavModule {
  id: string;
  title: string;
}

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export interface NavSection {
  key: string;
  label: string;
  items: NavItem[];
}

export interface NavFlags {
  isOwner: boolean;
  canKelola?: boolean;
  canFinance?: boolean;
  canPenerimaan?: boolean;
  canRiwayatBayar?: boolean;
  /** Buku baru aktif: riwayat pembayaran lama tidak ditampilkan. */
  tanpaRiwayat?: boolean;
  canInspeksi?: boolean;
  canKamar?: boolean;
  canTagihan?: boolean;
  canRisiko?: boolean;
  canPreForm?: boolean;
}

/** Urutan menu: Admin berdekatan (Administrasi, Teman Rara, Komunikasi), lalu divisi lain. Satu sumber untuk sidebar dan beranda. */
const SETELAH_ADMIN = ['Sales', 'Marketing', 'Maintenance', 'Inspeksi', 'Cleaning'];

const modul = (m: NavModule): NavItem => ({ href: `/ops/m/${m.id}`, label: m.title, icon: moduleIcon(m.id) });

/** Menyusun semua bagian menu sesuai hak akses. Bagian tanpa isi dibuang. */
export function buildSections(modules: NavModule[], f: NavFlags): NavSection[] {
  const byId = new Map(modules.map((m) => [m.id, m]));
  const grup = (label: string): NavSection => {
    const g = DIVISION_GROUPS.find((x) => x.label === label);
    const items = (g?.ids ?? []).map((id) => byId.get(id)).filter((m): m is NavModule => !!m).map(modul);
    if (label === 'Administrasi' && f.canKelola) items.push({ href: NAV_PENGHUNI.href, label: NAV_PENGHUNI.label, icon: NAV_PENGHUNI.icon });
    if (label === 'Administrasi' && f.canTagihan) items.push({ href: NAV_TAGIHAN.href, label: NAV_TAGIHAN.label, icon: NAV_TAGIHAN.icon });
    // tanpaRiwayat = buku baru menyala; sebelum itu menu Keuangan baru tidak ditampilkan.
    if (label === 'Keuangan' && f.tanpaRiwayat && (f.canFinance || f.canPenerimaan)) items.unshift({ ...NAV_KEUANGAN });
    return { key: label, label, items };
  };

  const hasCheckout = byId.has('checkout');
  const lihat = (n: { adminOnly?: true; preForm?: true; href: string }) =>
    (!n.adminOnly || f.canKelola || (n.href === '/ops/m/checkout' && hasCheckout)) && (!n.preForm || f.canPreForm);

  const sections: NavSection[] = [
    grup('Umum'),
    grup('Administrasi'),
    { key: 'teman-rara', label: 'Teman Rara', items: f.canKelola ? NAV_TEMAN_RARA.map(({ href, label, icon }) => ({ href, label, icon })) : [] },
    { key: 'komunikasi', label: 'Komunikasi', items: f.canKelola ? [{ href: NAV_DRAFT_INFO.href, label: NAV_DRAFT_INFO.label, icon: NAV_DRAFT_INFO.icon }] : [] },
    grup('Keuangan'),
    grup('Tata Tertib & Keselamatan'),
    {
      key: 'kamar',
      label: 'Kamar',
      items: [
        ...(f.canKamar ? [NAV_STATUS_KAMAR] : []),
        ...(f.canRisiko ? [NAV_RISIKO_PERAWATAN] : [])
      ].map(({ href, label, icon }) => ({ href, label, icon }))
    },
    {
      key: 'checkin',
      label: 'Check-in',
      items: f.canInspeksi ? NAV_CHECKIN.filter(lihat).map(({ href, label, icon }) => ({ href, label, icon })) : []
    },
    {
      key: 'checkout',
      label: 'Check-out',
      items: (f.canInspeksi || hasCheckout) ? NAV_CHECKOUT.filter(lihat).map(({ href, label, icon }) => ({ href, label, icon })) : []
    },
    {
      key: 'laporan',
      label: 'Laporan',
      items: f.canRiwayatBayar ? (f.tanpaRiwayat ? [NAV_LAPORAN_KEUANGAN] : [NAV_RIWAYAT_BAYAR, NAV_LAPORAN_KEUANGAN]).map(({ href, label, icon }) => ({ href, label, icon })) : []
    },
    ...SETELAH_ADMIN.map(grup),
    {
      key: 'pengaturan',
      label: 'Pengaturan',
      items: NAV_PENGATURAN
        .filter((n) => (n.ownerOnly ? f.isOwner : n.akses === 'finance' ? f.canFinance : n.akses === 'both' ? f.canKelola || f.canFinance : f.canKelola))
        .map(({ href, label, icon }) => ({ href, label, icon }))
    }
  ];

  return sections.filter((s) => s.items.length > 0);
}
