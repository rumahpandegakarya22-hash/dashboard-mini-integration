import { MEREK } from '@/config/merek';
/** Normalisasi No. HP Indonesia ke format 628xxxxxxxxx (dikembalikan sebagai TEKS). */
export function normalizePhone(input: string): string {
  let p = String(input).replace(/[^0-9+]/g, '');
  if (p.startsWith('+62')) p = '62' + p.slice(3);
  else if (p.startsWith('0')) p = '62' + p.slice(1);
  else if (p.startsWith('8')) p = '62' + p;
  if (!/^628[0-9]{7,12}$/.test(p)) {
    throw new Error(`No. HP tidak valid: "${input}". Contoh benar: 081234567890.`);
  }
  return p;
}

/** Angka dari teks rupiah. Minus dan koma desimal jadi NaN: dulu "-5000" diam-diam menjadi 5000 dan "5.000,50" menjadi 500050. */
function angkaRupiah(s: string): number {
  if (/^\s*(rp\.?\s*)?-/i.test(s) || /,\d{1,2}(?!\d)/.test(s)) return NaN;
  return parseInt(s.replace(/[^0-9]/g, ''), 10);
}

/** Parse nominal rupiah dari input UI ("850.000" / "Rp850.000" / 850000) → integer. */
export function parseRupiah(input: string | number): number {
  if (typeof input === 'number') {
    if (!Number.isFinite(input) || input < 0) throw new Error('Nominal tidak valid.');
    return Math.round(input);
  }
  const n = angkaRupiah(String(input));
  if (!Number.isFinite(n) || n <= 0) throw new Error(`Nominal tidak valid: "${input}".`);
  return n;
}

/**
 * Nominal OPSIONAL (boleh 0). Kosong → 0; "0" → 0; selain itu divalidasi.
 *
 * parseRupiah() sengaja menolak 0 karena dipakai field nominal WAJIB (mis.
 * Pengeluaran) yang memang tidak masuk akal bernilai nol. Tapi field opsional
 * seperti Budget / Spend Aktual / Denda / Pajak / Diskon sah bernilai 0 —
 * pola lama `values.x ? parseRupiah(values.x) : 0` gagal untuk input "0"
 * (string "0" truthy → parseRupiah melempar "Nominal tidak valid"). Ditemukan
 * saat migrasi Wave 2.
 */
export function parseRupiahOptional(input: unknown): number {
  const s = String(input ?? '').trim();
  if (!s) return 0;
  const n = angkaRupiah(s);
  if (!Number.isFinite(n) || n < 0) throw new Error(`Nominal tidak valid: "${s}".`);
  return n;
}

/** Validasi tanggal ISO (yyyy-mm-dd) dan batasi rentang wajar (2020–2035). */
export function parseDateISO(input: string): string {
  const m = String(input).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error(`Tanggal tidak valid: "${input}".`);
  const y = parseInt(m[1], 10);
  if (y < 2020 || y > 2035) throw new Error(`Tahun di luar rentang wajar: ${y}. Periksa lagi.`);
  const d = new Date(`${input}T00:00:00`);
  if (isNaN(d.getTime())) throw new Error(`Tanggal tidak valid: "${input}".`);
  return input;
}

/** 'YYYY-MM-DDTHH:MM' atau 'YYYY-MM-DD HH:MM' → 'YYYY-MM-DD HH:MM' (waktu WIB tanpa zona, sama dengan kolom tanggal lain). */
/** Tanggal lahir: parseDateISO menolak tahun lama, jadi punya pemeriksa sendiri. */
export function parseTanggalLahir(input: string): string {
  const s = String(input).trim();
  const d = new Date(`${s}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s
    || s < '1900-01-01' || d.getTime() > Date.now()) {
    throw new Error(`Tanggal lahir tidak valid: "${input}".`);
  }
  return s;
}

export function parseDateTimeLocal(input: string): string {
  const m = String(input).trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::\d{2})?$/);
  if (!m) throw new Error(`Tanggal-jam tidak valid: "${input}".`);
  const [, tgl, jam, menit] = m;
  if (Number(jam) > 23 || Number(menit) > 59) throw new Error(`Jam tidak valid: "${input}".`);
  return `${parseDateISO(tgl)} ${jam}:${menit}`;
}

/** Waktu sekarang di WIB, format 'YYYY-MM-DD HH:MM'. Server berjalan UTC, jadi zona dipaksa eksplisit. */
export function nowWib(d: Date = new Date()): string {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}`;
}

/** Selisih menit antara dua 'YYYY-MM-DD HH:MM'; null bila salah satu kosong/tidak valid atau urutannya terbalik. */
export function selisihMenit(dari: string | null | undefined, sampai: string | null | undefined): number | null {
  if (!dari || !sampai) return null;
  const a = Date.parse(String(dari).replace(' ', 'T') + ':00Z');
  const b = Date.parse(String(sampai).replace(' ', 'T') + ':00Z');
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return null;
  return Math.round((b - a) / 60000);
}

/**
 * Format nomor kamar baku: angka polos tanpa leading zero (mis. "9", "01" → "1").
 * ⚠️ "KTD-x" BUKAN format kamar — itu ID Penghuni Aktif (dikoreksi user 8 Jul). Lihat Tenant.id di master.ts.
 * Tapi data lama di sheet master kamar masih ada yang tertulis "KTD-1" dkk (data quality, PRD §13) —
 * tetap DITERIMA sebagai input & dinormalisasi ke angka polos, sama seperti normalizePhone menerima "0812...".
 */
export function normalizeRoomId(input: string): string {
  const m = String(input).trim().toUpperCase().match(new RegExp(`^(?:${MEREK.awalanId}[-\\s]?)?(\\d{1,3})$`));
  if (!m) throw new Error(`Nomor kamar tidak valid: "${input}".`);
  return String(parseInt(m[1], 10));
}

export function required(v: unknown, label: string): string {
  const s = String(v ?? '').trim();
  if (!s) throw new Error(`${label} wajib diisi.`);
  return s;
}

/** Terima 'yyyy-mm-dd', 'd/m/yyyy', atau format tanggal umum lain dari Sheets → ISO, null kalau gagal. */
export function toISODateFlexible(raw: string): string | null {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(s);
  if (!isNaN(d.getTime())) return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return null;
}
