// Peta ikon lucide per modul + pengelompokan divisi untuk navigasi.
// Satu gaya ikon (stroke 24×24) di seluruh app — tidak ada emoji sebagai ikon.

import { MEREK } from '@/config/merek';
import {  BarChart3,
  BedDouble,
  CalendarCheck,
  CheckSquare,
  Clapperboard,
  ClipboardCheck,
  ClipboardList,
  ClipboardPlus,
  DoorOpen,
  FileCog,
  FileSignature,
  Gavel, Scale, Gauge,
  Globe,
  Hammer,
  HardHat,
  HandCoins,
  History,
  Landmark,
  LayoutGrid,
  ListTodo,
  Megaphone,
  MessagesSquare,
  PackageMinus,
  Paperclip,
  ReceiptText,
  Sparkles,
  Brush,
  Store,
  Tag,
  TrendingUp,
  UserCog,
  UserRoundPlus,
  Users,
  UsersRound,
  Wallet,
  Wifi,
  Wrench,
  type LucideIcon
} from 'lucide-react';

const MODULE_ICONS: Record<string, LucideIcon> = {
  'penghuni-baru': UserRoundPlus,
  'pembayaran-sewa': Wallet,
  'checkout': DoorOpen,
  'pengeluaran': ReceiptText,
  'feedback': MessagesSquare,
  'survey': ClipboardList,
  'leads': TrendingUp,
  'konten': Clapperboard,
  'promosi': Megaphone,
  'perawatan-preventif': Wrench,
  'perbaikan-korektif': Hammer,
  'inspeksi-kebersihan': Sparkles,
  'kegiatan-cleaning': Brush,
  'inspeksi-fasilitas': ClipboardCheck,
  'wo-admin': FileCog,
  'wo-owner': FileCog,
  'wo-inspeksi': FileCog,
  'wo-cleaning': FileCog,
  'pengajuan-owner': FileCog,
  'pemakaian-stok-cleaning': PackageMinus,
  'pemakaian-stok-maintenance': PackageMinus,
  'daily-task': ListTodo,
  'aktivitas-finansial': ReceiptText,
  'pelanggaran-peraturan': Gavel,
  'kecelakaan-kerja': HardHat,
  'kamar-siap': BedDouble,
  'tambah-vendor': Store,
  'tambah-waiting-list': ClipboardPlus
};

export function moduleIcon(id: string): LucideIcon {
  return MODULE_ICONS[id] ?? LayoutGrid;
}

/** Kelompok modul per divisi — urutan tampil di sidebar & beranda. */
export const DIVISION_GROUPS: { label: string; ids: string[] }[] = [
  { label: 'Umum', ids: ['daily-task', 'wo-admin', 'wo-owner', 'pengajuan-owner'] },
  {
    label: 'Administrasi',
    ids: ['pembayaran-sewa', 'feedback']
  },
  { label: 'Keuangan', ids: ['aktivitas-finansial'] },
  { label: 'Tata Tertib & Keselamatan', ids: ['pelanggaran-peraturan', 'kecelakaan-kerja'] },
  { label: 'Sales', ids: ['survey', 'tambah-waiting-list'] },
  { label: 'Marketing', ids: ['leads', 'konten', 'promosi'] },
  { label: 'Maintenance', ids: ['perawatan-preventif', 'perbaikan-korektif', 'pemakaian-stok-maintenance', 'tambah-vendor'] },
  { label: 'Inspeksi', ids: ['inspeksi-kebersihan', 'inspeksi-fasilitas', 'wo-inspeksi', 'kamar-siap'] },
  { label: 'Cleaning', ids: ['kegiatan-cleaning', 'wo-cleaning', 'pemakaian-stok-cleaning'] }
];

export const NAV_TEMAN_RARA: { href: string; label: string; icon: LucideIcon }[] = MEREK.temanRara
  ? [
      { href: '/ops/admin/pengumuman', label: 'Pengumuman', icon: Megaphone },
      { href: '/ops/admin/akun-penghuni', label: 'Akun Penghuni', icon: UsersRound }
    ]
  : [];

/**
 * Admin Landing Page ada di proyek landing sendiri. Tautan ini membuka tab baru lewat route penghubung yang
 * menukar sesi dashboard jadi tiket masuk ke admin landing (tanpa mengetik password). Terpisah dari canKelola
 * karena Marketing juga perlu akses.
 */
export const NAV_LANDING_PAGE = { href: '/api/ops/landing-admin/masuk', label: 'Setting Landing Page', icon: Globe };

/** Riwayat Pembayaran — owner, admin, finance, sales. */
export const NAV_RIWAYAT_BAYAR = { href: '/ops/admin/riwayat-pembayaran', label: 'Riwayat Pembayaran', icon: History };

/** Halaman Setting Deposit + Kelola Kamar/User — hanya untuk owner/admin/finance (Pengaturan). */
export const NAV_PENGATURAN: { href: string; label: string; icon: LucideIcon; ownerOnly?: true; akses?: 'finance' | 'both' }[] = [
  { href: '/ops/admin/wifi', label: 'Kredensial WiFi', icon: Wifi },
  { href: '/ops/admin/deposit', label: 'Setting Deposit', icon: HandCoins, akses: 'finance' },
  { href: '/ops/admin/kontrak', label: 'Setting Kontrak Sewa', icon: FileSignature, akses: 'both' },
  { href: '/ops/admin/aset-tetap', label: 'Aset Tetap & Penyusutan', icon: Landmark, akses: 'finance' },
  { href: '/ops/admin/aturan-poin', label: 'Aturan Poin', icon: Scale },
  { href: '/ops/admin/aturan-kri', label: 'Aturan KRI', icon: Gauge, ownerOnly: true },
  { href: '/ops/admin/kamar', label: 'Kelola Harga Kamar', icon: Tag, ownerOnly: true },
  { href: '/ops/admin/tipe-kamar', label: 'Atur Tipe Kamar', icon: BedDouble, ownerOnly: true },
  { href: '/ops/admin/upload-wajib', label: 'Upload Wajib', icon: Paperclip, ownerOnly: true },
  { href: '/ops/admin/users', label: 'Kelola User', icon: Users, ownerOnly: true }
];

/** Ubah Data Penghuni — dipindah dari Teman Rara ke area Administrasi. */
export const NAV_PENGHUNI = { href: '/ops/admin/penghuni', label: 'Ubah Data Penghuni', icon: UserCog };

/** Navigasi grup Check-in — owner, admin, operasional. */
export const NAV_CHECKIN: { href: string; label: string; icon: LucideIcon; adminOnly?: true; preForm?: true }[] = [
  { href: '/ops/admin/daftar-booking', label: 'Daftar Booking', icon: CalendarCheck, adminOnly: true },
  { href: '/ops/admin/perjanjian', label: 'Perjanjian Kontrak Sewa', icon: FileSignature, adminOnly: true },
  { href: '/ops/admin/pre-checkin', label: 'Pre-Check In Form', icon: ClipboardCheck, preForm: true },
  { href: '/ops/admin/approval-checkin', label: 'Approval Check-in', icon: CheckSquare, adminOnly: true },
  { href: '/ops/m/penghuni-baru', label: 'Penghuni Baru & Review', icon: UserRoundPlus, adminOnly: true },
];

/** Laporan Keuangan PSAK — owner, admin, finance, sales. */
export const NAV_LAPORAN_KEUANGAN = { href: '/ops/admin/laporan-keuangan', label: 'Laporan', icon: BarChart3 };

/** Buku akuntansi baru: owner, finance. */
export const NAV_KEUANGAN = { href: '/ops/keuangan', label: 'Keuangan', icon: Wallet };

/** Navigasi grup Check-out — owner, admin, operasional. */
export const NAV_CHECKOUT: { href: string; label: string; icon: LucideIcon; adminOnly?: true; preForm?: true }[] = [
  { href: '/ops/m/checkout', label: 'Daftar Pengajuan Checkout', icon: DoorOpen, adminOnly: true },
  { href: '/ops/admin/pre-checkout', label: 'Pre-Check Out Form', icon: ClipboardList, preForm: true },
  { href: '/ops/admin/approval-checkout', label: 'Approval Check-out', icon: CheckSquare, adminOnly: true },
];

/** Tagihan sewa — owner, admin. */
export const NAV_TAGIHAN = { href: '/ops/admin/tagihan', label: 'Tagihan Sewa', icon: ReceiptText };

/** Status Kamar (tombol Maintenance manual) — owner, operasional. */
export const NAV_STATUS_KAMAR = { href: '/ops/admin/status-kamar', label: 'Status Kamar', icon: BedDouble };

/** Risiko Perawatan (KRI) — owner, operasional. */
export const NAV_RISIKO_PERAWATAN = { href: '/ops/admin/risiko-perawatan', label: 'Risiko Perawatan', icon: Gauge };

/** Draft Info Admin (pengumuman siap kirim ke WhatsApp) — owner, admin. */
export const NAV_DRAFT_INFO = { href: '/ops/admin/draft-info', label: 'Draft Info Admin', icon: Megaphone };
