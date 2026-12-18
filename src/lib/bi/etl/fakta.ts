import type { Client, InStatement } from '@libsql/client';
import { pseudonim } from './dim';
import type { KonteksEtl } from './jalankan';

type Hasil = { masuk: number; gagal: number };
const TGL = "GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'";
const adalahTgl = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s);
export const kunciTgl = (s: unknown): number | null => (adalahTgl(s) ? Number(s.slice(0, 10).replaceAll('-', '')) : null);
export const potongTgl = (s: unknown): string | null => (adalahTgl(s) ? s.slice(0, 10) : null);

function rentang(dari: string, sampai: string): string[] {
  const out: string[] = [];
  for (const d = new Date(`${dari}T00:00:00Z`); d.toISOString().slice(0, 10) <= sampai; d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

/* Upsert massal per kunci alami (sumber_id, ref). Baris tabel ini yang tidak disentuh run ini (void, dibalik, dihapus
   di sumber) dibuang, supaya BI selalu sama dengan sumber. */
export async function simpan(k: KonteksEtl, tabel: string, kolom: string[], rows: [string, ...unknown[]][]): Promise<number> {
  const stmts: InStatement[] = [];
  const set = ['etl_run_id', ...kolom].map((c) => `${c} = excluded.${c}`).join(', ');
  for (let i = 0; i < rows.length; i += 100) {
    const potong = rows.slice(i, i + 100);
    const tanda = `(${Array(4 + kolom.length).fill('?').join(', ')})`;
    stmts.push({
      sql: `INSERT INTO ${tabel} (location_key, etl_run_id, sumber_id, ref, ${kolom.join(', ')}) VALUES ${potong.map(() => tanda).join(', ')}
            ON CONFLICT (sumber_id, ref) DO UPDATE SET ${set}`,
      args: potong.flatMap(([ref, ...data]) => [k.locationKey, k.runId, k.sumberId, ref, ...(data as never[])])
    });
  }
  let n = 0;
  for (let i = 0; i < stmts.length; i += 25) n += (await k.bi.batch(stmts.slice(i, i + 25), 'write')).reduce((a, x) => a + x.rowsAffected, 0);
  await k.bi.execute({ sql: `DELETE FROM ${tabel} WHERE sumber_id = ? AND location_key = ? AND etl_run_id IS NOT ?`, args: [k.sumberId, k.locationKey, k.runId] });
  return n;
}

const catatDq = (k: KonteksEtl, nama: string, lulus: boolean, detail: string) =>
  k.bi.execute({ sql: 'INSERT INTO dq_check (etl_run_id, nama, lulus, detail) VALUES (?, ?, ?, ?)', args: [k.runId, nama, lulus ? 1 : 0, detail] });

// ---- kunci dimensi ----

type Versi = { key: number; dari: string; sampai: string | null; rentable: boolean };

async function versiKamar(k: KonteksEtl, awalSejarah?: string): Promise<Map<string, Versi[]>> {
  const rows = (await k.bi.execute({
    sql: 'SELECT room_key, room_id, valid_from, valid_to, rentable_flag FROM dim_room WHERE location_key = ? ORDER BY room_id, valid_from', args: [k.locationKey]
  })).rows;
  const peta = new Map<string, Versi[]>();
  for (const r of rows) {
    const daftar = peta.get(String(r.room_id)) ?? [];
    daftar.push({ key: Number(r.room_key), dari: String(r.valid_from), sampai: r.valid_to ? String(r.valid_to) : null, rentable: Number(r.rentable_flag) === 1 });
    peta.set(String(r.room_id), daftar);
  }
  // Versi pertama sebuah kamar dicatat sejak ETL pertama; sebelum itu atributnya dianggap sama dengan versi pertama.
  // Hari sebelum ETL pertama dianggap tersedia: status perawatan hari ini tidak berlaku mundur.
  if (awalSejarah) for (const v of peta.values()) if (awalSejarah < v[0].dari) v.unshift({ key: v[0].key, dari: awalSejarah, sampai: v[0].dari, rentable: true });
  return peta;
}

function kunciKamarPada(peta: Map<string, Versi[]>, noKamar: unknown, tgl: string | null): number | null {
  const v = peta.get(String(noKamar ?? ''));
  if (!v) return null;
  return (v.find((x) => tgl !== null && x.dari <= tgl && (x.sampai === null || tgl < x.sampai)) ?? v[v.length - 1]).key;
}

async function kunciPenyewa(k: KonteksEtl): Promise<(id: unknown) => number | null> {
  const garam = process.env.BI_SALT;
  if (!garam) throw new Error('BI_SALT belum di-set di environment (garam pseudonim penghuni).');
  const peta = new Map((await k.bi.execute('SELECT tenant_hash, tenant_key FROM dim_tenant')).rows.map((r) => [String(r.tenant_hash), Number(r.tenant_key)]));
  return (id) => (id ? peta.get(pseudonim(String(id), garam)) ?? null : null);
}

async function kunciAkun(k: KonteksEtl): Promise<Map<number, { key: number; capexOpex: string | null }>> {
  return new Map((await k.bi.execute('SELECT account_code, account_key, capex_opex FROM dim_account')).rows.map((r) => [Number(r.account_code), { key: Number(r.account_key), capexOpex: r.capex_opex ? String(r.capex_opex) : null }]));
}

// ---- okupansi ----

export interface Hunian { noKamar: string; mulai: string; selesai: string | null }
export interface VersiKamar { noKamar: string; dari: string; sampai: string | null; rentable: boolean; roomKey?: number }
export interface KamarHari { tanggal: string; noKamar: string; available: boolean; occupied: boolean; bentrok: boolean; roomKey?: number }

/** Satu baris per kamar-hari yang kamarnya ada. Terisi bila mulai <= d < selesai (hari keluar dihitung kosong). */
export function hitungOkupansi(hunian: Hunian[], kamar: VersiKamar[], dari: string, sampai: string): KamarHari[] {
  const perKamar = new Map<string, Hunian[]>();
  for (const h of hunian) perKamar.set(h.noKamar, [...(perKamar.get(h.noKamar) ?? []), h]);
  const hari = rentang(dari, sampai);
  const out: KamarHari[] = [];
  for (const kv of kamar) {
    const h = perKamar.get(kv.noKamar) ?? [];
    for (const tanggal of hari) {
      if (tanggal < kv.dari || (kv.sampai !== null && tanggal >= kv.sampai)) continue;
      const terisi = h.filter((x) => x.mulai <= tanggal && (x.selesai === null || tanggal < x.selesai)).length;
      out.push({ tanggal, noKamar: kv.noKamar, available: kv.rentable, occupied: terisi > 0, bentrok: terisi > 1, roomKey: kv.roomKey });
    }
  }
  return out;
}

// ponytail: hitung ulang seluruh riwayat tiap refresh; tambah jendela waktu bila riwayat > 2 tahun terasa lambat.
export async function muatOkupansi(k: KonteksEtl): Promise<Hasil> {
  const hunian = (await k.src.execute(`SELECT no_kamar, substr(tanggal_mulai, 1, 10) mulai, NULLIF(substr(tanggal_selesasi, 1, 10), '') selesai
    FROM occupancy_history WHERE tanggal_mulai ${TGL}`)).rows.map((r) => ({ noKamar: String(r.no_kamar), mulai: String(r.mulai), selesai: r.selesai ? String(r.selesai) : null }));
  const awal = hunian.reduce((a, h) => (h.mulai < a ? h.mulai : a), k.hariIni);
  const peta = await versiKamar(k, hunian.length ? awal : undefined);
  const kamar: VersiKamar[] = [...peta].flatMap(([noKamar, vs]) => vs.map((v) => ({ noKamar, dari: v.dari, sampai: v.sampai, rentable: v.rentable, roomKey: v.key })));
  const gagal = hunian.filter((h) => !peta.has(h.noKamar)).length;
  const hasil = hunian.length ? hitungOkupansi(hunian, kamar, awal, k.hariIni) : [];
  const masuk = await simpan(k, 'fact_occupancy', ['date_key', 'room_key', 'available_flag', 'occupied_flag', 'bentrok'],
    hasil.map((x) => [`${x.tanggal}|${x.noKamar}`, kunciTgl(x.tanggal), x.roomKey ?? null, x.available ? 1 : 0, x.occupied ? 1 : 0, x.bentrok ? 1 : 0]));
  const bentrok = hasil.filter((x) => x.bentrok).length;
  await catatDq(k, 'tidak ada kamar-hari bentrok', bentrok === 0, `${bentrok} kamar-hari bentrok`);
  return { masuk, gagal };
}

// ---- sewa ----

export async function muatSewa(k: KonteksEtl): Promise<Hasil> {
  const penyewa = await kunciPenyewa(k);
  const peta = await versiKamar(k);
  const kamarPenghuni = new Map((await k.src.execute('SELECT id_penghuni, no_kamar FROM occupancy_history')).rows.map((r) => [String(r.id_penghuni), r.no_kamar]));
  const rows = (await k.src.execute(`SELECT id, id_penghuni, periode_awal, periode_akhir, bruto, diskon FROM akt_tagihan WHERE jenis = 'sewa' AND void_pada IS NULL`)).rows;
  const masuk = await simpan(k, 'fact_rentals',
    ['tenant_key', 'room_key', 'rental_start_date', 'rental_end_date', 'contracted_rent', 'discount', 'net_rent', 'rental_status'],
    rows.map((r) => {
      const bruto = Number(r.bruto), diskon = Number(r.diskon ?? 0);
      const mulai = potongTgl(r.periode_awal), akhir = potongTgl(r.periode_akhir);
      return [`tagihan:${r.id}`, penyewa(r.id_penghuni), kunciKamarPada(peta, kamarPenghuni.get(String(r.id_penghuni)), mulai), mulai, akhir, bruto, diskon, bruto - diskon,
        akhir !== null && akhir < k.hariIni ? 'selesai' : 'berjalan'];
    }));
  return { masuk, gagal: 0 };
}

// ---- keuangan ----

const ALOKASI_BERSIH = 'NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = a.transaksi_id)';

export async function cekKeuangan(k: KonteksEtl): Promise<void> {
  const total = async (db: Client, sql: string, args: (string | number)[] = []) => Number((await db.execute({ sql, args })).rows[0].t ?? 0);
  const [sumberBayar, biBayar] = [
    await total(k.src, `SELECT SUM(a.nominal) t FROM akt_alokasi a WHERE ${ALOKASI_BERSIH}`),
    await total(k.bi, 'SELECT SUM(payment_amount) t FROM fact_payments WHERE location_key = ?', [k.locationKey])
  ];
  await catatDq(k, 'total pembayaran BI = total alokasi bersih di sumber', sumberBayar === biBayar, `sumber ${sumberBayar}, BI ${biBayar}`);
  const [sumberBeban, biBeban] = [
    await total(k.src, "SELECT SUM(j.debit - j.kredit) t FROM akt_jurnal j JOIN akt_akun ak ON ak.kode = j.akun_kode WHERE ak.kelompok = 'Beban'"),
    await total(k.bi, "SELECT SUM(amount) t FROM fact_expenses WHERE capex_opex_flag = 'OPEX' AND location_key = ?", [k.locationKey])
  ];
  await catatDq(k, 'total beban BI = total beban bersih di sumber', sumberBeban === biBeban, `sumber ${sumberBeban}, BI ${biBeban}`);
}

export async function muatKeuangan(k: KonteksEtl): Promise<Hasil> {
  const penyewa = await kunciPenyewa(k);
  const peta = await versiKamar(k);
  const akun = await kunciAkun(k);
  const kamarPenghuni = new Map((await k.src.execute('SELECT id_penghuni, no_kamar FROM occupancy_history')).rows.map((r) => [String(r.id_penghuni), r.no_kamar]));
  const tagihan = (await k.src.execute(`SELECT t.id, t.nomor, t.id_penghuni, t.periode_awal, t.bruto, t.diskon, t.pajak, t.void_pada, tr.tanggal tgl
    FROM akt_tagihan t JOIN akt_transaksi tr ON tr.id = t.transaksi_id`)).rows;
  const info = new Map(tagihan.map((t) => [Number(t.id), t]));
  const cicilan = new Map<number, { nominal: number; tempo: string }[]>();
  for (const c of (await k.src.execute('SELECT tagihan_id, nominal, jatuh_tempo FROM akt_jadwal_cicilan ORDER BY tagihan_id, ke')).rows) {
    cicilan.set(Number(c.tagihan_id), [...(cicilan.get(Number(c.tagihan_id)) ?? []), { nominal: Number(c.nominal), tempo: String(c.jatuh_tempo) }]);
  }
  const jatuhTempoDasar = (t: Record<string, unknown>) => potongTgl(t.periode_awal) ?? potongTgl(t.tgl);
  const ruangDan = (id: unknown) => ({ tenant: penyewa(id), kamarNo: kamarPenghuni.get(String(id)) });

  // Kewajiban: satu baris per cicilan; tanpa jadwal, satu baris pada awal periode (sewa dibayar di muka) atau tanggal tagihan.
  const tagihanRows: [string, ...unknown[]][] = [];
  for (const t of tagihan) {
    if (t.void_pada) continue;
    const id = Number(t.id);
    const { tenant, kamarNo } = ruangDan(t.id_penghuni);
    const jadwal = cicilan.get(id);
    const total = Number(t.bruto) - Number(t.diskon ?? 0) + Number(t.pajak ?? 0);
    const bagi = jadwal ?? [{ nominal: total, tempo: jatuhTempoDasar(t) ?? '' }];
    bagi.forEach((c, i) => {
      if (c.nominal !== 0 && kunciTgl(c.tempo) !== null) {
        tagihanRows.push([jadwal ? `tagihan:${id}:${i + 1}` : `tagihan:${id}`, tenant, kunciKamarPada(peta, kamarNo, potongTgl(c.tempo)), kunciTgl(c.tempo), String(t.nomor), c.nominal]);
      }
    });
  }

  // Pembayaran: alokasi yang transaksinya belum dibalik; jatuh tempo = cicilan ke-n untuk pembayaran ke-n.
  const alokasi = (await k.src.execute(`SELECT a.id, a.tagihan_id, a.nominal, tr.tanggal FROM akt_alokasi a JOIN akt_transaksi tr ON tr.id = a.transaksi_id
    WHERE ${ALOKASI_BERSIH} ORDER BY tr.tanggal, a.id`)).rows;
  const urutan = new Map<number, number>();
  let gagal = 0;
  const bayarRows: [string, ...unknown[]][] = [];
  for (const a of alokasi) {
    const t = info.get(Number(a.tagihan_id));
    if (!t) { gagal++; continue; }
    const i = urutan.get(Number(a.tagihan_id)) ?? 0;
    urutan.set(Number(a.tagihan_id), i + 1);
    const jadwal = cicilan.get(Number(a.tagihan_id));
    const tempo = jadwal ? jadwal[Math.min(i, jadwal.length - 1)].tempo : jatuhTempoDasar(t);
    const { tenant, kamarNo } = ruangDan(t.id_penghuni);
    bayarRows.push([`alokasi:${a.id}`, tenant, kunciKamarPada(peta, kamarNo, potongTgl(a.tanggal)), kunciTgl(a.tanggal), kunciTgl(tempo), String(t.nomor), Number(a.nominal), 'dibayar']);
  }

  // Beban dan CAPEX per baris jurnal; pendapatan akrual = kredit - debit akun Pendapatan.
  const jurnal = (await k.src.execute(`SELECT j.id, j.akun_kode, j.debit, j.kredit, ak.kelompok, ak.arus_kas, ak.saldo_normal, tr.tanggal
    FROM akt_jurnal j JOIN akt_akun ak ON ak.kode = j.akun_kode JOIN akt_transaksi tr ON tr.id = j.transaksi_id
    WHERE ak.kelompok IN ('Beban', 'Pendapatan', 'Aset')`)).rows;
  const bebanRows: [string, ...unknown[]][] = [];
  const pendapatanRows: [string, ...unknown[]][] = [];
  for (const j of jurnal) {
    const a = akun.get(Number(j.akun_kode));
    const dk = Number(j.debit) - Number(j.kredit);
    if (!a || dk === 0) continue;
    if (j.kelompok === 'Pendapatan') pendapatanRows.push([`jurnal:${j.id}`, kunciTgl(j.tanggal), a.key, -dk]);
    // Akun kontra (akumulasi penyusutan) bersaldo normal kredit, bukan belanja modal.
    else if (j.kelompok === 'Beban' || (j.arus_kas === 'Investasi' && j.saldo_normal === 'Debit')) bebanRows.push([`jurnal:${j.id}`, kunciTgl(j.tanggal), a.key, dk, a.capexOpex]);
  }

  const masuk =
    (await simpan(k, 'fact_billing', ['tenant_key', 'room_key', 'due_date_key', 'invoice_ref', 'amount'], tagihanRows)) +
    (await simpan(k, 'fact_payments', ['tenant_key', 'room_key', 'payment_date_key', 'due_date_key', 'invoice_ref', 'payment_amount', 'payment_status'], bayarRows)) +
    (await simpan(k, 'fact_expenses', ['date_key', 'account_key', 'amount', 'capex_opex_flag'], bebanRows)) +
    (await simpan(k, 'fact_revenue', ['date_key', 'account_key', 'amount'], pendapatanRows));
  await cekKeuangan(k);
  return { masuk, gagal };
}

// ---- maintenance ----

export async function muatMaintenance(k: KonteksEtl): Promise<Hasil> {
  const peta = await versiKamar(k);
  const rows: [string, ...unknown[]][] = [];
  for (const [kode, tabel] of [['cm', 'maintenance_cm'], ['pm', 'maintenance_pm']] as const) {
    for (const r of (await k.src.execute(`SELECT id_tiket, tanggal_lapor, tanggal_selesai, kategori, lokasi_item, biaya, status, durasi_perbaikan_hari FROM ${tabel}`)).rows) {
      const no = /(?:kamar|room|no\.?)\s*(\d{1,3})\b/i.exec(String(r.lokasi_item ?? ''))?.[1];
      rows.push([`${kode}:${r.id_tiket}`, kunciTgl(r.tanggal_lapor), kunciTgl(r.tanggal_selesai), no ? kunciKamarPada(peta, no, potongTgl(r.tanggal_lapor)) : null,
        r.kategori ?? null, r.biaya == null ? null : Number(r.biaya), r.durasi_perbaikan_hari == null ? null : Number(r.durasi_perbaikan_hari) * 24, r.status ?? null]);
    }
  }
  return { masuk: await simpan(k, 'fact_maintenance', ['report_date_key', 'completion_date_key', 'room_key', 'issue_category', 'repair_cost', 'resolution_hours', 'status'], rows), gagal: 0 };
}
