// Satu daftar role untuk Dashboard, Mini App Ops, dan Inventory Stock.
// Pengawas hanya ada di Dashboard (baca semua halaman seperti Owner), bukan di Mini App Ops.
export const ROLES = ['owner', 'pengawas', 'admin', 'finance', 'operasional', 'sales', 'marketing'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  pengawas: 'Pengawas',
  admin: 'Admin',
  finance: 'Finance',
  operasional: 'Operasional',
  sales: 'Sales',
  marketing: 'Marketing'
};

/** Role yang boleh masuk Dashboard. */
export const DASHBOARD_ROLES = ['owner', 'pengawas', 'admin', 'finance', 'marketing', 'operasional', 'sales'] as const;
export type DashboardRole = (typeof DASHBOARD_ROLES)[number];

/** Role yang boleh masuk Mini App Ops (semua kecuali Pengawas). */
export const OPS_ROLES = ROLES.filter((r) => r !== 'pengawas') as Exclude<Role, 'pengawas'>[];

export function isOpsRole(r: unknown): r is Exclude<Role, 'pengawas'> {
  return typeof r === 'string' && (OPS_ROLES as readonly string[]).includes(r);
}

/** Role yang melihat semua halaman Dashboard tanpa redaksi data (Owner dan Pengawas). */
export const isFullView = (r: unknown): boolean => r === 'owner' || r === 'pengawas';

/** Kunci lama yang masih tersimpan di Clerk sebelum migrasi → kunci baru. */
const LEGACY_ROLE_ALIAS: Record<string, Role> = {
  admin_finance: 'admin',
  staff_admin: 'admin',
  staff_finance: 'finance',
  staff_maintenance: 'operasional',
  staff_inspeksi: 'operasional',
  staff_cleaning: 'operasional',
  staff_sales: 'sales',
  staff_marketing: 'marketing'
};

/** Terima kunci baru maupun lama; selain itu null. Dipakai saat membaca metadata Clerk. */
export function normalizeRole(v: unknown): Role | null {
  if (typeof v !== 'string') return null;
  if ((ROLES as readonly string[]).includes(v)) return v as Role;
  return LEGACY_ROLE_ALIAS[v] ?? null;
}

export function isDashboardRole(r: unknown): r is DashboardRole {
  return typeof r === 'string' && (DASHBOARD_ROLES as readonly string[]).includes(r);
}

/** Modul yang boleh diakses tiap role (owner: semua). */
export const MODULE_ACCESS: Record<string, Role[]> = {
  'penghuni-baru': ['admin'],
  'pembayaran-sewa': ['admin'],
  'checkout': ['admin', 'finance'],
  'pengeluaran': ['finance'],
  'pendapatan-non-sewa': ['finance'],
  'aktivitas-finansial': ['finance'],
  'feedback': ['admin'],
  'survey': ['sales'],
  'leads': ['marketing'],
  'konten': ['marketing'],
  'promosi': ['marketing'],
  'tambah-vendor': ['operasional'],
  'tambah-waiting-list': ['sales'],
  'perawatan-preventif': ['operasional'],
  'perbaikan-korektif': ['operasional'],
  'inspeksi-kebersihan': ['operasional'],
  'kegiatan-cleaning': ['operasional'],
  'inspeksi-fasilitas': ['operasional'],
  'wo-admin': ['admin', 'finance', 'sales', 'marketing'],
  'wo-owner': ['owner'],
  'wo-inspeksi': ['operasional'],
  'wo-cleaning': ['operasional'],
  'pengajuan-owner': ['operasional', 'sales', 'marketing'],
  'pemakaian-stok-cleaning': ['operasional'],
  'pemakaian-stok-maintenance': ['operasional'],
  'pelanggaran-peraturan': ['admin'],
  'kecelakaan-kerja': ['admin', 'operasional'],
  'kamar-siap': ['operasional'],
  'daily-task': ['admin', 'finance', 'sales', 'marketing', 'operasional']
};

export function canAccess(role: Role, moduleId: string): boolean {
  // Owner tidak mengajukan persetujuan ke dirinya sendiri dan memakai form work order sendiri (wo-owner).
  if (role === 'owner') return moduleId !== 'pengajuan-owner' && moduleId !== 'wo-admin';
  return (MODULE_ACCESS[moduleId] || []).includes(role);
}

/** Nilai work_orders.divisi_asal untuk pengajuan ke Owner. Admin/Finance mengajukan lewat form Work Order. */
export const ASAL_PENGAJUAN: Partial<Record<Role, string>> = {
  admin: 'Admin', finance: 'Finance', operasional: 'Operasional', sales: 'Sales', marketing: 'Marketing'
};

/**
 * Divisi di DB (work_orders.tujuan_divisi, dst.) yang ditangani tiap role.
 * Nilai DB tidak digabung: Operasional menangani ketiganya.
 */
export const ROLE_DIVISI: Partial<Record<Role, string[]>> = {
  owner: ['Owner'],
  admin: ['Admin'],
  finance: ['Finance'],
  sales: ['Sales'],
  marketing: ['Marketing'],
  operasional: ['Maintenance', 'Inspeksi', 'Cleaning']
};

/** Inventory Stock: hanya Owner, Admin, Operasional. */
export const canUseInventory = (r: Role | null | undefined): boolean =>
  r === 'owner' || r === 'admin' || r === 'operasional';

/** Pre-Check In/Out Form (inspeksi kondisi kamar): Owner dan Operasional saja. */
export const canUsePreForm = (r: Role | null | undefined): boolean => r === 'owner' || r === 'operasional';

/** Pengelola Admin (Kelola Kamar/User, Wifi, Aturan Poin, Pengumuman, Penghuni): Owner + Admin. */
export const isAdmin = (r: Role | null | undefined): boolean => r === 'owner' || r === 'admin';

/** Pengelola Finance (Deposit, Aset Tetap, Aktivitas Finansial): Owner + Finance. */
export const isFinance = (r: Role | null | undefined): boolean => r === 'owner' || r === 'finance';

/** Role yang memakai kelompok KPI/target/laporan "admin_finance" di Dashboard (kunci data lama, tidak dimigrasi). */
export const isAdminFinanceGroup = (r: unknown): boolean => r === 'admin' || r === 'finance' || r === 'admin_finance';

export const hanyaOwner = (role: string): boolean => role === 'owner';
