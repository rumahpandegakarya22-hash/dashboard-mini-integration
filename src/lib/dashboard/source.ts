/* =========================================================================
   Kost — Sumber Data Turso untuk dashboard (ON-READ)

   PORT VERBATIM dari `server/turso-source.js` + bagian baca dari
   `server/turso.js` repo Dashboard lama (Fase 2 migrasi).

   Menyatukan:  baca Turso  →  compute.ts (hitung kolom formula)
                →  sheet-map.ts (render ke bentuk tab spreadsheet).

   Mengekspor:
     • readComputedTables()  → { table: [rowObject terhitung] }   (untuk /api/dashboard/db)
     • readComputedSheets()  → { "NAMA TAB": [[header],[row]...] } (untuk /api/dashboard/sheets)

   Selain tabel Turso, adapter juga MEN-TURUNKAN tab "PENGHUNI" dari data
   booking + kamar, karena migrasi tidak membuat tabel penghuni tersendiri
   sedangkan dashboard butuh daftar penghuni aktif (okupansi, jatuh tempo).

   Catatan port:
   - Klien libSQL diambil dari `lib/core/turso.ts` (DB & env sama persis),
     bukan klien kedua — lihat §3 yang menempatkan turso di lib/core.
   - Cache in-memory 60 detik dipertahankan APA ADANYA di sini. Mitigasi R6
     (unstable_cache Next agar efektif di serverless) diterapkan di lapisan
     Route Handler pada Fase 3, bukan dengan mengubah modul ini.
   ========================================================================= */

import { turso } from '@/lib/core/turso';
import { cached, TTL } from '@/lib/core/cache';
import { computeAll, type DbRow, type DbTables } from './compute';
import { loadTargets } from './targets-db';
import { SHEET_MAP } from './sheet-map';
import { bukuBaru } from '@/lib/laporan/sumber';
import { coaBentukLama, jurnalBentukLama, paymentBentukLama } from '@/lib/laporan/bentuk-lama';

const DARI_BUKU_BARU: Record<string, (db: ReturnType<typeof turso>) => Promise<DbRow[]>> = {
  coa: coaBentukLama, jurnal_transaksi: jurnalBentukLama, payment: paymentBentukLama
};

/** Daftar tabel yang dibaca dashboard — verbatim dari server/turso.js. */
const TABLES = [
  'kamar',
  'booking',
  'leads',
  'survey',
  'coa',
  'jurnal_transaksi',
  'maintenance_cm',
  'maintenance_pm',
  'vendor',
  'content',
  'promotion',
  'dokumen',
  'logbook_divisi',
  'occupancy_history',
  'payment',
  'active_tenant'
];

export type SheetGrid = (string | number | null)[][];
export type SheetsOut = Record<string, SheetGrid>;

const TTL_L1 = 10 * 1000; // cache in-memory (L1) 10 detik
let cache: { at: number; tables: DbTables | null; sheets: SheetsOut | null; gagal: string[] } = {
  at: 0,
  tables: null,
  sheets: null,
  gagal: []
};

export function isConfigured(): boolean {
  return !!process.env.TURSO_DATABASE_URL;
}

/* Baca 1 tabel → array of row-object (kolom → nilai). */
async function readTable(name: string): Promise<DbRow[]> {
  const rs = await turso().execute(`SELECT * FROM "${name}"`);
  return rs.rows.map((row: any) => {
    // rs.rows sudah object-like; salin agar plain object murni
    const o: DbRow = {};
    for (const col of rs.columns) o[col] = row[col];
    return o;
  });
}

/* Baca SEMUA tabel → { tableName: [rows] }. Tabel yang error (mis. belum ada)
   dikembalikan sebagai array kosong + dicatat, tidak menggagalkan keseluruhan. */
export async function readAllTables(): Promise<{ tables: DbTables; gagal: string[] }> {
  // Baca semua tabel PARALEL (sebelumnya sequential = ~20 round-trip beruntun,
  // ~2 dtk. Turso remote ~100ms/query; paralel memangkas ke ~0.35 dtk).
  const gagal: string[] = [];
  const hasil = await Promise.all(
    TABLES.map(async (t): Promise<[string, DbRow[]]> => {
      try {
        const rows = bukuBaru() && DARI_BUKU_BARU[t] ? await DARI_BUKU_BARU[t](turso()) : await readTable(t);
        // Payment yang di-void/dikoreksi tidak ikut hitungan dashboard.
        return [t, t === 'payment' ? rows.filter((r) => r.status !== 'Cancelled') : rows];
      } catch (e: any) {
        console.warn(`[turso] gagal baca tabel ${t}: ${e?.message}`);
        gagal.push(t);
        return [t, []];
      }
    })
  );
  return { tables: Object.fromEntries(hasil), gagal };
}

function fmtCell(v: any): any {
  if (v === null || v === undefined) return '';
  return v;
}

/* Ubah {table: rows} terhitung → {tabTitle: 2D array} sesuai SHEET_MAP. */
function toSheets(tables: DbTables): SheetsOut {
  const out: SheetsOut = {};
  for (const [table, def] of Object.entries(SHEET_MAP)) {
    const rows = tables[table] || [];
    const header = def.columns.map((x) => x.header);
    const body = rows.map((r) => def.columns.map((x) => fmtCell(r[x.col])));
    out[def.title] = [header, ...body];
  }
  // Tab turunan PENGHUNI (dari booking aktif + master kamar)
  out['PENGHUNI (dari Booking)'] = derivePenghuni(tables);
  return out;
}

/* Turunkan daftar penghuni AKTIF dari booking. Status yang dihitung sebagai
   penghuni saat ini: selain "Check-out" dan yang dibatalkan (Cancel/Batal).
   Diperkaya profil dari tabel `active_tenant` (kontak darurat 2 set, email, dll;
   dirawat trigger check-in/out) — match by id_penghuni, lalu nama
   (case-insensitive), lalu fallback no kamar. */
export function derivePenghuni(tables: DbTables): SheetGrid {
  const kamarByNo: Record<string, DbRow> = {};
  for (const k of tables.kamar || []) kamarByNo[String(k.no_kamar)] = k;
  const profById: Record<string, DbRow> = {};
  const profByNama: Record<string, DbRow> = {};
  const profByKamar: Record<string, DbRow> = {};
  for (const p of tables.active_tenant || tables.penghuni || []) {
    if (p.id_penghuni) profById[String(p.id_penghuni).trim()] = p;
    if (p.nama_lengkap) profByNama[String(p.nama_lengkap).trim().toLowerCase()] = p;
    if (p.no_kamar != null && p.no_kamar !== '') profByKamar[String(p.no_kamar).trim()] = p;
  }

  const header = [
    'No',
    'ID Penghuni',
    'Nama Lengkap',
    'Panggilan',
    'No Kamar',
    'Jenis Kamar',
    'Asal Daerah',
    'Pekerjaan',
    'Instansi',
    'Tgl Masuk',
    'Jatuh Tempo',
    'Durasi',
    'Status',
    'No HP Penghuni',
    'Nomor Darurat 1',
    'Relasi 1',
    'Nama Kontak 1',
    'Nomor Darurat 2',
    'Relasi 2',
    'Nama Kontak 2',
    'Email',
    'Nopol',
    'Kendaraan'
  ];

  const aktif = (s: any): boolean => {
    const t = String(s || '').toLowerCase();
    return !!t && !/check-?out|keluar|cancel|batal/.test(t);
  };
  const v = (x: any): any => (x == null ? '' : x);

  let n = 0;
  const body: SheetGrid = (tables.booking || [])
    .filter((b) => b.nama_penyewa && aktif(b.status_booking))
    .map((b) => {
      n++;
      const km = kamarByNo[String(b.kamar_no)];
      const pr =
        profById[String(b.id_penghuni || '').trim()] ||
        profByNama[String(b.nama_penyewa).trim().toLowerCase()] ||
        profByKamar[String(b.kamar_no)] ||
        {};
      return [
        n,
        v(b.id_penghuni),
        b.nama_penyewa,
        v(pr.nama_panggilan),
        b.kamar_no != null ? b.kamar_no : '',
        km ? km.tipe_kamar : '',
        v(pr.asal_daerah),
        v(pr.pekerjaan),
        v(pr.instansi),
        b.tgl_masuk || '',
        b.tgl_keluar_est || '', // dipakai sbg "Jatuh Tempo" (akhir kontrak)
        b.durasi_bulan != null ? b.durasi_bulan : '',
        b.status_booking || '',
        b.no_hp || v(pr.no_hp),
        v(pr.nomor_darurat_1),
        v(pr.hubungan_kontak_darurat_1),
        v(pr.nama_kontak_darurat_1),
        v(pr.nomor_darurat_2),
        v(pr.hubungan_kontak_darurat_2),
        v(pr.nama_kontak_darurat_2),
        v(pr.email),
        v(pr.nopol),
        v(pr.nama_kendaraan)
      ];
    });

  // Penghuni lama (check-in sebelum sistem booking) hanya ada di active_tenant —
  // tanpa baris booking. Tambahkan agar daftar penghuni & okupansi lengkap.
  const seenId = new Set<string>();
  const seenKamar = new Set<string>();
  for (const r of body) {
    if (r[1]) seenId.add(String(r[1]).trim());
    if (r[4] !== '') seenKamar.add(String(r[4]));
  }
  for (const p of tables.active_tenant || tables.penghuni || []) {
    if (!p.nama_lengkap) continue;
    const noKamar = String(
      p.no_kamar != null && p.no_kamar !== ''
        ? p.no_kamar
        : String(p.kamar_id || '').replace(/[^0-9]/g, '')
    );
    if (
      (p.id_penghuni && seenId.has(String(p.id_penghuni).trim())) ||
      (noKamar && seenKamar.has(noKamar))
    )
      continue;
    n++;
    const km = kamarByNo[noKamar];
    body.push([
      n,
      v(p.id_penghuni),
      p.nama_lengkap,
      v(p.nama_panggilan),
      noKamar,
      km ? km.tipe_kamar : '',
      v(p.asal_daerah),
      v(p.pekerjaan),
      v(p.instansi),
      v(p.tanggal_masuk),
      '',
      '',
      'Aktif',
      v(p.no_hp),
      v(p.nomor_darurat_1),
      v(p.hubungan_kontak_darurat_1),
      v(p.nama_kontak_darurat_1),
      v(p.nomor_darurat_2),
      v(p.hubungan_kontak_darurat_2),
      v(p.nama_kontak_darurat_2),
      v(p.email),
      v(p.nopol),
      v(p.nama_kendaraan)
    ]);
  }
  return [header, ...body];
}

/* L2 persisten (Next Data Cache, TTL.dashboard=15 menit) — bertahan lintas request &
   instance serverless, mengganti kelemahan cache in-memory saat cold start.
   Hanya membungkus pembacaan DB (murni, tanpa auth). */
// `slot` ikut jadi key: tiap 15 menit key baru, jadi data lama tidak disajikan sambil disegarkan di belakang.
// Hasil yang tidak utuh dilempar supaya tidak ikut tersimpan 15 menit.
const readAllTablesCached = cached(async (_slot: number) => {
  const hasil = await readAllTables();
  if (hasil.gagal.length) throw new Error(`tabel gagal dibaca: ${hasil.gagal.join(', ')}`);
  return hasil;
}, ['dashboard', 'all-tables'], TTL.dashboard, ['dashboard']);

async function loadAll(force?: boolean) {
  // L1 in-memory (0ms) untuk hit beruntun dalam satu instance.
  if (!force && cache.tables && Date.now() - cache.at < TTL_L1) return cache;
  const slot = Math.floor(Date.now() / (TTL.dashboard * 1000));
  const { tables: raw, gagal } = force ? await readAllTables() : await readAllTablesCached(slot).catch(readAllTables);
  // Batas SLA tiket diatur di tabel kpi_target (Owner/kepala Operasional); gagal baca = bawaan 3 hari.
  const computed = computeAll(raw, { slaHari: (await loadTargets()).sla_hari });
  cache = { at: Date.now(), tables: computed, sheets: toSheets(computed), gagal };
  return cache;
}

export async function readComputedTables(force?: boolean): Promise<DbTables> {
  return (await loadAll(force)).tables!;
}

/** Nama tabel yang gagal dibaca pada muat terakhir (kosong = semua utuh). */
export async function readTabelGagal(): Promise<string[]> {
  return (await loadAll()).gagal;
}

export async function readComputedSheets(force?: boolean): Promise<SheetsOut> {
  return (await loadAll(force)).sheets!;
}
