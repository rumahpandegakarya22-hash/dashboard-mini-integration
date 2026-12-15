/* Salin invoice_sewa, invoice_dp, dan sanksi lama ke akt_tagihan. Jurnal riwayatnya sudah tersalin (LAMA-*), jadi di sini
   hanya kepala tanpa baris: tidak ada angka yang dihitung dua kali. */
import type { Client, Transaction } from '@libsql/client';
import { bacaLama } from './salin';
import { AkuntansiError, dalamTransaksi, tulisTransaksi } from './posting';
import { terbitTagihan } from './tagihan';

interface Opsi { sebelumPeriksa?: (tx: Transaction) => Promise<void> }
type Konek = Pick<Client, 'execute'>;
const OLEH = 'salin-riwayat';
const tanggalDari = (x: unknown, cadangan: string) => (x ? String(x).slice(0, 10) : cadangan);

export async function daftarDp(db: Konek): Promise<{ noInv: string; idPenghuni: string; kamar: string; jumlah: number; tanggal: string; saran: 'terpakai' | 'tersedia' | 'periksa' }[]> {
  const pakai = new Map<string, number>();
  for (const b of await bacaLama(db)) {
    const m = /^Pemakaian DP (\S+)/.exec(b.ketBaru);
    if (m) pakai.set(m[1], (pakai.get(m[1]) ?? 0) + b.nominal);
  }
  const r = await db.execute('SELECT no_inv, id_penghuni, no_kamar, grand_total, COALESCE(tanggal_pembayaran, created_at) tgl FROM invoice_dp WHERE void_pada IS NULL ORDER BY id');
  const total = new Map<string, number>();
  for (const x of r.rows) total.set(String(x.id_penghuni), (total.get(String(x.id_penghuni)) ?? 0) + Number(x.grand_total));
  return r.rows.map((x) => {
    const id = String(x.id_penghuni), dipakai = pakai.get(id) ?? 0, semua = total.get(id) ?? 0;
    return {
      noInv: String(x.no_inv), idPenghuni: id, kamar: String(x.no_kamar ?? ''), jumlah: Number(x.grand_total), tanggal: tanggalDari(x.tgl, ''),
      saran: dipakai === 0 ? 'tersedia' : dipakai >= semua ? 'terpakai' : 'periksa'
    };
  });
}

/** Total dan dibayar per penghuni: dihitung dari tabel lama vs akt_tagihan hasil salinan. Kosong = cocok. */
export async function bandingkanTagihan(db: Konek) {
  const peta = new Map<string, { lama: { total: number; dibayar: number }; baru: { total: number; dibayar: number } }>();
  const ambil = (id: string) => {
    const v = peta.get(id) ?? { lama: { total: 0, dibayar: 0 }, baru: { total: 0, dibayar: 0 } };
    peta.set(id, v);
    return v;
  };
  const lama = await db.execute(`SELECT id_penghuni id, SUM(grand_total) total, SUM(CASE WHEN tanggal_pembayaran IS NOT NULL THEN grand_total ELSE 0 END) dibayar
                                 FROM invoice_sewa WHERE void_pada IS NULL GROUP BY 1`);
  for (const x of lama.rows) Object.assign(ambil(String(x.id)).lama, { total: Number(x.total), dibayar: Number(x.dibayar) });
  const denda = await db.execute("SELECT id_penghuni id, SUM(denda) total FROM sanksi_penghuni WHERE status = 'belum_dilaksanakan' AND dibayar_pada IS NULL AND denda > 0 GROUP BY 1");
  for (const x of denda.rows) ambil(String(x.id)).lama.total += Number(x.total);
  const baru = await db.execute(`SELECT s.id_penghuni id, SUM(s.total) total, SUM(s.dibayar) dibayar FROM akt_tagihan_saldo s JOIN akt_tagihan t ON t.id = s.tagihan_id
                                 WHERE s.void_pada IS NULL AND (t.transaksi_id LIKE 'TAGLAMA-%' OR (t.nomor LIKE 'DND-%' AND t.transaksi_id LIKE 'TAG-DND-%')) GROUP BY 1`);
  for (const x of baru.rows) Object.assign(ambil(String(x.id)).baru, { total: Number(x.total), dibayar: Number(x.dibayar) });
  return [...peta].filter(([, v]) => v.lama.total !== v.baru.total || v.lama.dibayar !== v.baru.dibayar).map(([idPenghuni, v]) => ({ idPenghuni, ...v }));
}

async function periksaData(db: Konek, dpTerpakai: string[]): Promise<string[]> {
  const galat: string[] = [];
  const inv = await db.execute('SELECT id, no_inv, id_penghuni, tanggal_pembayaran, void_pada, grand_total, COALESCE(diskon, 0) diskon, COALESCE(pajak, 0) pajak FROM invoice_sewa');
  const dobel = new Set<string>(), lihat = new Set<string>();
  for (const x of inv.rows) {
    const no = String(x.no_inv);
    if (lihat.has(no)) dobel.add(no);
    lihat.add(no);
    if (x.id_penghuni == null) galat.push(`${no}: id_penghuni kosong`);
    if (x.void_pada == null && x.tanggal_pembayaran == null) galat.push(`${no}: belum lunas, terbitkan ulang di Keuangan setelah peralihan`);
    if (Number(x.grand_total) + Number(x.diskon) - Number(x.pajak) <= 0) galat.push(`${no}: nominal tidak valid`);
  }
  for (const no of dobel) galat.push(`${no}: nomor invoice ganda`);
  const bayar = await db.execute("SELECT id_payment, status FROM payment WHERE invoice_sewa_id IS NOT NULL AND status NOT IN ('Paid', 'Cancelled')");
  for (const x of bayar.rows) galat.push(`${x.id_payment}: payment berstatus ${x.status}, tentukan perlakuannya`);
  const dp = new Set((await db.execute('SELECT no_inv FROM invoice_dp WHERE void_pada IS NULL')).rows.map((x) => String(x.no_inv)));
  for (const no of dpTerpakai) if (!dp.has(no)) galat.push(`${no}: ditandai DP terpakai tetapi tidak ada di invoice_dp`);
  return galat;
}

export async function salinTagihan(
  db: Client, p: { dpTerpakai: string[]; tanggal: string }, opsi: Opsi = {}
): Promise<{ tagihan: number; alokasi: number; dp: number; denda: number }> {
  const galat = await periksaData(db, p.dpTerpakai);
  if (galat.length) throw new Error(`Penyalinan tagihan dibatalkan, ${galat.length} masalah:\n${galat.slice(0, 20).join('\n')}`);

  return dalamTransaksi(db, async (tx) => {
    const hasil = { tagihan: 0, alokasi: 0, dp: 0, denda: 0 };
    const sudah = new Set((await tx.execute('SELECT invoice_sewa_id FROM akt_tagihan WHERE invoice_sewa_id IS NOT NULL')).rows.map((x) => Number(x.invoice_sewa_id)));
    const inv = await tx.execute('SELECT *, COALESCE(diskon, 0) dsk, COALESCE(pajak, 0) pjk FROM invoice_sewa ORDER BY id');
    for (const i of inv.rows) {
      const id = Number(i.id);
      if (sudah.has(id)) continue;
      const tgl = tanggalDari(i.tanggal_pembayaran ?? i.created_at, p.tanggal), lunas = i.tanggal_pembayaran != null && i.void_pada == null;
      const kepala = { oleh: OLEH, idPenghuni: String(i.id_penghuni), jenis: 'tagihan_lama', baris: [] };
      await tulisTransaksi(tx, { ...kepala, id: `TAGLAMA-${id}`, tanggal: tgl, keterangan: `Tagihan lama ${i.no_inv}` });
      const total = Number(i.grand_total);
      await tx.execute({
        sql: `INSERT INTO akt_tagihan (nomor, id_penghuni, jenis, periode_awal, periode_akhir, bruto, diskon, pajak, transaksi_id, invoice_sewa_id, void_pada, void_alasan)
              VALUES (?, ?, 'sewa', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [i.no_inv, i.id_penghuni, i.periode_awal, i.periode_akhir, total + Number(i.dsk) - Number(i.pjk), i.dsk, i.pjk, `TAGLAMA-${id}`, id, i.void_pada ?? null, i.void_alasan ?? null]
      });
      hasil.tagihan++;
      if (!lunas) continue;
      await tulisTransaksi(tx, { ...kepala, id: `BAYARLAMA-${id}`, tanggal: tgl, jenis: 'terima_tagihan', keterangan: `Terima sewa lama ${i.no_inv} · Kwitansi ${i.no_inv}-K1` });
      await tx.execute({
        sql: 'INSERT INTO akt_alokasi (transaksi_id, tagihan_id, nominal) VALUES (?, (SELECT id FROM akt_tagihan WHERE invoice_sewa_id = ?), ?)',
        args: [`BAYARLAMA-${id}`, id, total]
      });
      hasil.alokasi++;
    }

    for (const d of (await tx.execute('SELECT no_inv, id_penghuni, COALESCE(tanggal_pembayaran, created_at) tgl FROM invoice_dp WHERE void_pada IS NULL ORDER BY id')).rows) {
      const no = String(d.no_inv);
      if (p.dpTerpakai.includes(no)) continue;
      const baru = await tulisTransaksi(tx, {
        oleh: OLEH, idPenghuni: d.id_penghuni == null ? null : String(d.id_penghuni), id: `DPLAMA-${no}`, tanggal: tanggalDari(d.tgl, p.tanggal),
        jenis: 'dp', keterangan: `DP lama ${no}`, baris: []
      });
      if (baru) hasil.dp++;
    }

    const sanksi = await tx.execute(`SELECT s.id, s.id_penghuni, s.denda, COALESCE(o.no_kamar, '-') kamar FROM sanksi_penghuni s LEFT JOIN occupancy_history o ON o.id_penghuni = s.id_penghuni
                                     WHERE s.status = 'belum_dilaksanakan' AND s.dibayar_pada IS NULL AND s.denda > 0 ORDER BY s.id`);
    for (const s of sanksi.rows) {
      if ((await tx.execute({ sql: 'SELECT 1 FROM akt_tagihan WHERE nomor = ?', args: [`DND-${s.id}`] })).rows.length) continue;
      await terbitTagihan(tx, { nomor: `DND-${s.id}`, idPenghuni: String(s.id_penghuni), noKamar: String(s.kamar), jenis: 'denda', sewa: 0, denda: Number(s.denda), tanggal: p.tanggal, oleh: OLEH });
      hasil.denda++;
    }

    await opsi.sebelumPeriksa?.(tx);
    const selisih = (await bandingkanTagihan(tx)).map((x) => `${x.idPenghuni}: lama ${x.lama.total}/${x.lama.dibayar}, baru ${x.baru.total}/${x.baru.dibayar}`);
    const timpang = Number((await tx.execute('SELECT count(*) c FROM akt_transaksi_timpang')).rows[0].c);
    if (timpang) selisih.push(`${timpang} transaksi timpang`);
    if (selisih.length) throw new AkuntansiError('INVALID', `Penyalinan tagihan dibatalkan, hasil salinan tidak sama dengan data lama (${selisih.length} selisih):\n${selisih.slice(0, 20).join('\n')}`);
    return hasil;
  });
}
