import { canAccess, type Role } from './roles';

/** Peran selain Owner yang boleh membuka berkas Drive (KTP, bukti bayar, foto kerja). */
const PEMBUKA_BERKAS: Role[] = ['admin', 'finance', 'operasional'];
export const bolehBukaBerkas = (r: Role): boolean => r === 'owner' || PEMBUKA_BERKAS.includes(r);

/* Berkas R2 membawa jenisnya di ID, jadi hak buka bisa per jenis. Jenis tak terdaftar hanya Owner. */
const PERAN_BUKA: Record<string, Role[]> = {
  penghuni: ['admin', 'finance'],
  kontrak: ['admin', 'finance'],
  'pembayaran-dp': ['admin', 'finance'],
  'pembayaran-sewa': ['admin', 'finance'],
  nota: ['admin', 'finance'],
  invoice: ['admin', 'finance'],
  feedback: ['admin'],
  pelanggaran: ['admin'],
  pengaduan: ['admin', 'finance', 'operasional'], // foto aduan, diunggah dari Teman Rara
  'kondisi-kamar': ['admin', 'finance', 'operasional'],
  maintenance: ['admin', 'operasional'],
  cleaning: ['admin', 'operasional'],
  'work-order': ['admin', 'finance', 'operasional'],
  'work-order-dokumen': ['admin', 'finance'],
  pengajuan: [] // lampiran pengajuan ke Owner: hanya Owner
};
export const bolehBukaJenis = (r: Role, jenis: string): boolean => r === 'owner' || (PERAN_BUKA[jenis] ?? []).includes(r);

/** Jenis unggahan → peran yang boleh mengunggah (Owner selalu boleh). Jenis tak dikenal ditolak. */
export const PERAN_UPLOAD: Record<string, Role[]> = {
  penghuni: ['admin'],
  kontrak: ['admin'],
  'pembayaran-dp': ['admin', 'finance'],
  'pembayaran-sewa': ['admin', 'finance'],
  nota: ['finance'],
  feedback: ['admin'],
  pelanggaran: ['admin'],
  'kondisi-kamar': ['admin', 'finance', 'operasional'], // admin & finance: form Checkout
  maintenance: ['operasional'],
  cleaning: ['operasional'],
  'work-order': ['sales', 'operasional'],
  'work-order-dokumen': ['admin', 'finance', 'sales', 'marketing'],
  pengajuan: ['operasional', 'sales', 'marketing']
};
export const bolehUpload = (r: Role, kind: string): boolean => r === 'owner' || (PERAN_UPLOAD[kind] ?? []).includes(r);

/** Data master yang memuat data penghuni atau keuangan. Selain ini terbuka bagi semua peran yang login. */
const MASTER_SENSITIF = new Set(['tenants', 'checkout-belum-siap', 'accounts', 'akun-pendapatan', 'kaslist', 'sumber-dana']);

function memakaiMaster(node: unknown, type: string): boolean {
  if (!node || typeof node !== 'object') return false;
  if ((node as { master?: unknown }).master === type) return true;
  return Object.values(node).some((v) => memakaiMaster(v, type));
}

/** Master sensitif hanya untuk peran yang punya modul yang memakainya. */
export function bolehMaster(role: Role, type: string, modul: { id: string }[], boleh = canAccess): boolean {
  if (role === 'owner' || !MASTER_SENSITIF.has(type)) return true;
  return modul.some((m) => memakaiMaster(m, type) && boleh(role, m.id));
}
