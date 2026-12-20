import type { Client } from '@libsql/client';

/* Pengganti workflow n8n "Jatuh Tempo Sewa". Satu baris per penghuni aktif yang belum punya invoice terbayar,
   masih punya sisa tagihan, atau jatuh tempo sewanya dalam `hariAhead` hari. */

const SQL = `
WITH s AS (
  SELECT * FROM akt_tagihan_saldo WHERE void_pada IS NULL
),
lunas AS (
  SELECT id_penghuni, MAX(date(periode_akhir)) AS jatuh_tempo
  FROM s WHERE jenis = 'sewa' AND sisa <= 0 GROUP BY id_penghuni
),
buka AS (
  SELECT id_penghuni, SUM(sisa) AS sisa, SUM(dibayar) AS dibayar
  FROM s WHERE sisa > 0 GROUP BY id_penghuni
)
SELECT a.nama_lengkap AS nama,
       a.no_kamar     AS kamar,
       l.jatuh_tempo,
       (SELECT COALESCE(x.harga_sewa,0) + COALESCE(x.tambahan_listrik,0) FROM invoice_sewa x
         WHERE x.id_penghuni = a.id_penghuni AND x.void_pada IS NULL
         ORDER BY x.periode_akhir DESC, x.id DESC LIMIT 1) AS tarif,
       COALESCE(b.sisa, 0)    AS sisa,
       COALESCE(b.dibayar, 0) AS dicicil
FROM active_tenant a
LEFT JOIN lunas l ON l.id_penghuni = a.id_penghuni
LEFT JOIN buka  b ON b.id_penghuni = a.id_penghuni
WHERE l.jatuh_tempo IS NULL
   OR b.sisa > 0
   OR l.jatuh_tempo <= date('now','+7 hours','+' || ? || ' days')
ORDER BY (l.jatuh_tempo IS NULL), l.jatuh_tempo, CAST(a.no_kamar AS INTEGER)`;

export interface BarisJatuhTempo {
  nama: string | null; kamar: string | null; jatuh_tempo: string | null; tarif: number | null; sisa: number | null; dicicil: number | null;
}

export async function bacaJatuhTempo(db: Client, hariAhead: number): Promise<BarisJatuhTempo[]> {
  const r = await db.execute({ sql: SQL, args: [hariAhead] });
  return r.rows.map((x) => ({
    nama: x.nama == null ? null : String(x.nama), kamar: x.kamar == null ? null : String(x.kamar),
    jatuh_tempo: x.jatuh_tempo == null ? null : String(x.jatuh_tempo),
    tarif: x.tarif == null ? null : Number(x.tarif), sisa: Number(x.sisa ?? 0), dicicil: Number(x.dicicil ?? 0)
  }));
}

const esc = (s: unknown) => String(s ?? '-').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rp = (n: unknown) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
const BATAS_PESAN = 3800;
const ddmmyyyy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('-');

/** Daftar pesan Telegram (HTML); kosong bila tidak ada baris. */
export function susunPesanJatuhTempo(rows: BarisJatuhTempo[], hariAhead: number, hariIni: string): string[] {
  if (!rows.length) return [];
  const selisih = (d: string) => Math.round((Date.parse(d) - Date.parse(hariIni)) / 86_400_000);
  const g = { late: [] as string[], today: [] as string[], soon: [] as string[], open: [] as string[], none: [] as string[] };
  let total = 0, hitung = 0;
  for (const r of rows) {
    const dasar = `• Kamar ${esc(r.kamar)} — ${esc(r.nama)}`;
    const sisa = Number(r.sisa || 0);
    const cicil = sisa > 0 ? ` — sisa tagihan ${rp(sisa)}${Number(r.dicicil) > 0 ? ` (sudah dicicil ${rp(r.dicicil)})` : ''}` : '';
    if (!r.jatuh_tempo) { g.none.push(dasar + cicil); total += sisa; continue; }
    const d = selisih(r.jatuh_tempo);
    const jauh = d > hariAhead; // muncul hanya karena masih ada sisa
    total += sisa > 0 ? sisa : Number(r.tarif || 0);
    hitung++;
    const ket = d < 0 ? `telat ${-d} hari` : d === 0 ? 'hari ini' : `H-${d}`;
    const baris = `${dasar} — ${ddmmyyyy(r.jatuh_tempo)} (${ket}) — ${rp(r.tarif)}/bln${cicil}`;
    (d < 0 ? g.late : d === 0 ? g.today : jauh ? g.open : g.soon).push(baris);
  }

  const lines = [`<b>📅 Jatuh Tempo Sewa — ${ddmmyyyy(hariIni)}</b>`, `${hitung} kamar · estimasi tagihan ${rp(total)}`, ''];
  const bagian = (judul: string, a: string[]) => { if (a.length) lines.push(`<b>${judul} (${a.length})</b>`, ...a, ''); };
  bagian('🔴 Sudah lewat', g.late);
  bagian('🟠 Hari ini', g.today);
  bagian('🟡 Dalam waktu dekat', g.soon);
  bagian('🧾 Masih ada sisa tagihan', g.open);
  bagian('⚪ Belum ada invoice terbayar', g.none);

  const potongan: string[] = [];
  let cur = '';
  for (const l of lines) {
    if ((cur + '\n' + l).length > BATAS_PESAN) { potongan.push(cur); cur = l; }
    else cur += (cur ? '\n' : '') + l;
  }
  if (cur) potongan.push(cur);
  return potongan;
}

export async function jalankanJatuhTempo(
  db: Client, kirim: (teks: string) => Promise<void>, hariIni: string, hariAhead: number
): Promise<{ baris: number; pesan: number }> {
  const rows = await bacaJatuhTempo(db, hariAhead);
  const pesan = susunPesanJatuhTempo(rows, hariAhead, hariIni);
  for (const p of pesan) await kirim(p);
  return { baris: rows.length, pesan: pesan.length };
}
