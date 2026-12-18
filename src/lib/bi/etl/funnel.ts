import { potongTgl, simpan } from './fakta';
import type { KonteksEtl } from './jalankan';

// Anggaran sewa bulanan yang masuk akal; di luar rentang ini (0, salah ketik) dianggap tidak diisi.
const budgetValid = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 100_000 && n <= 100_000_000 ? Math.round(n) : null;
};
const teks = (v: unknown): string | null => (v == null || String(v).trim() === '' ? null : String(v).trim());

export async function muatFunnel(k: KonteksEtl): Promise<{ masuk: number; gagal: number }> {
  const interval = new Map<string, { dari: string; sampai: string | null; nominal: number }[]>();
  for (const r of (await k.bi.execute({
    sql: "SELECT tipe_kamar, nominal, valid_from, valid_to FROM harga_kamar_riwayat WHERE location_key = ? AND tier = '1' ORDER BY valid_from, id", args: [k.locationKey]
  })).rows) {
    interval.set(String(r.tipe_kamar), [...(interval.get(String(r.tipe_kamar)) ?? []), { dari: String(r.valid_from), sampai: r.valid_to ? String(r.valid_to) : null, nominal: Number(r.nominal) }]);
  }
  const hargaBerlaku = (tipe: string | null, tgl: string | null): number | null =>
    tipe && tgl ? ([...(interval.get(tipe) ?? [])].reverse().find((x) => x.dari <= tgl && (x.sampai === null || tgl < x.sampai))?.nominal ?? null) : null;

  const rows: [string, ...unknown[]][] = [];
  const tambah = (ref: string, tanggal: unknown, tahap: string, tipe: unknown, budget: number | null, alasan: string | null, sumber: string | null) => {
    const t = potongTgl(tanggal), tp = teks(tipe);
    rows.push([ref, t, tahap, tp, budget, hargaBerlaku(tp, t), alasan, sumber]);
  };

  for (const r of (await k.src.execute('SELECT id, tanggal, kamar_dicari, budget, sumber_leads FROM leads')).rows) {
    tambah(`lead:${r.id}`, r.tanggal, 'lead', r.kamar_dicari, budgetValid(r.budget), null, teks(r.sumber_leads));
  }
  for (const r of (await k.src.execute('SELECT id, tanggal_survey, kamar_ditinjau FROM survey')).rows) {
    tambah(`survey:${r.id}`, r.tanggal_survey, 'survey', r.kamar_ditinjau, null, null, null);
  }
  for (const r of (await k.src.execute(`SELECT b.no_booking, b.tanggal_booking, b.status_booking, b.alasan_cancel, b.sumber_leads, kam.tipe_kamar
    FROM booking b LEFT JOIN kamar kam ON CAST(kam.no_kamar AS TEXT) = CAST(b.kamar_no AS TEXT)`)).rows) {
    const batal = r.status_booking === 'Dibatalkan';
    tambah(`booking:${r.no_booking}`, r.tanggal_booking, batal ? 'batal' : 'booking', r.tipe_kamar, null, batal ? teks(r.alasan_cancel) : null, teks(r.sumber_leads));
  }
  // Daftar tunggu tidak punya tanggal terstruktur: tanggal NULL.
  for (const r of (await k.src.execute('SELECT id, tipe, budget_max FROM waiting_list')).rows) {
    tambah(`waiting:${r.id}`, null, 'waiting', r.tipe, budgetValid(r.budget_max), null, null);
  }

  return { masuk: await simpan(k, 'fact_funnel', ['tanggal', 'tahap', 'tipe_kamar', 'budget', 'harga_berlaku', 'alasan_batal', 'sumber_lead'], rows), gagal: 0 };
}
