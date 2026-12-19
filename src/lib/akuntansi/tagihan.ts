/* Tagihan penghuni: terbit, pelunasan, pembatalan. */
import type { Client, Transaction } from '@libsql/client';
import { parseDateISO } from '../core/validate';
import { irisPerBulan, tambahBulan } from '../jurnal';
import { AkuntansiError, balikTransaksi, dalamTransaksi, tulisTransaksi, periodeTertutup } from './posting';

export interface TagihanBaru {
  nomor: string; idPenghuni: string; noKamar: string;
  jenis: 'sewa' | 'denda' | 'selisih_kamar' | 'tambahan';
  /** Wajib untuk sewa. */
  periodeAwal?: string; jumlahBulan?: number;
  sewa: number; listrik?: number; denda?: number; diskon?: number; pajak?: number;
  invoiceSewaId?: number; tanggal: string; oleh: string; keterangan?: string;
}

export interface SaldoTagihan {
  id: number; nomor: string; idPenghuni: string; jenis: string; periodeAkhir: string | null;
  total: number; dibayar: number; sisa: number; voidPada: string | null;
}

export const kurangiHari = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

export async function terbitTagihan(tx: Transaction, t: TagihanBaru): Promise<number> {
  const { sewa, listrik = 0, denda = 0, diskon = 0, pajak = 0 } = t;
  const bruto = sewa + listrik + denda;
  // Selisih kamar berlaku untuk sisa masa sewa, jadi pendapatannya dibagi per bulan seperti sewa.
  const berperiode = t.jenis === 'sewa' || t.jenis === 'selisih_kamar';
  const bulan = berperiode ? t.jumlahBulan ?? 0 : 0;
  if (berperiode && (bulan < 1 || !t.periodeAwal)) throw new AkuntansiError('INVALID', 'Periode wajib.');
  if (bruto <= 0 || diskon < 0 || diskon > bruto || pajak < 0) throw new AkuntansiError('INVALID', 'Nominal tagihan tidak valid.');

  const id = `TAG-${t.nomor}`;
  const periode = bulan > 0;
  const kepala = { oleh: t.oleh, idPenghuni: t.idPenghuni };
  const baru = await tulisTransaksi(tx, {
    ...kepala, id, tanggal: t.tanggal, jenis: 'tagihan_terbit', keterangan: `Tagihan ${t.nomor} kamar ${t.noKamar}${t.keterangan ? ` · ${t.keterangan}` : ''}`,
    baris: [
      { akun: 1003, debit: bruto - diskon + pajak, kredit: 0 },
      { akun: 4901, debit: diskon, kredit: 0 },
      { akun: periode ? 2004 : 4001, debit: 0, kredit: periode ? sewa + listrik : sewa },
      { akun: 4006, debit: 0, kredit: periode ? 0 : listrik },
      { akun: 4005, debit: 0, kredit: denda },
      { akun: 2006, debit: 0, kredit: pajak }
    ]
  });
  if (!baru) throw new AkuntansiError('INVALID', `Nomor tagihan ${t.nomor} sudah dipakai.`);

  let n = 0;
  for (let i = 0; i < bulan; i++) {
    const awal = tambahBulan(t.periodeAwal!, i);
    const akhir = kurangiHari(tambahBulan(t.periodeAwal!, i + 1));
    for (const [akun, total, nama] of [[4001, sewa, 'Sewa'], [4006, listrik, 'Listrik']] as const) {
      const rata = Math.floor(total / bulan);
      const porsi = i === bulan - 1 ? total - rata * (bulan - 1) : rata;
      if (porsi <= 0) continue;
      for (const s of irisPerBulan(awal, akhir, porsi)) {
        await tulisTransaksi(tx, {
          ...kepala, id: `${id}-A${++n}`, tanggal: (await periodeTertutup(tx, s.mulai)) ? t.tanggal : s.mulai, jenis: 'akui_pendapatan',
          keterangan: `Pengakuan sewa bln-${i + 1} ${nama} ${t.nomor} (${t.noKamar})`,
          baris: [{ akun: 2004, debit: s.nominal, kredit: 0 }, { akun, debit: 0, kredit: s.nominal }]
        });
      }
    }
  }

  const periodeAkhir = periode ? tambahBulan(t.periodeAwal!, bulan) : null;
  const r = await tx.execute({
    sql: `INSERT INTO akt_tagihan (nomor, id_penghuni, jenis, periode_awal, periode_akhir, bruto, diskon, pajak, transaksi_id, invoice_sewa_id, keterangan)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    args: [t.nomor, t.idPenghuni, t.jenis, t.periodeAwal ?? null, periodeAkhir, bruto, diskon, pajak, id, t.invoiceSewaId ?? null, t.keterangan ?? null]
  });
  return Number(r.rows[0].id);
}

export async function saldoTagihan(db: Client | Transaction, f: { idPenghuni?: string; terbuka?: boolean } = {}): Promise<SaldoTagihan[]> {
  const syarat = [f.idPenghuni ? 'id_penghuni = ?' : '', f.terbuka ? 'sisa > 0 AND void_pada IS NULL' : ''].filter(Boolean);
  const r = await db.execute({
    sql: `SELECT * FROM akt_tagihan_saldo ${syarat.length ? `WHERE ${syarat.join(' AND ')}` : ''} ORDER BY periode_akhir, tagihan_id`,
    args: f.idPenghuni ? [f.idPenghuni] : []
  });
  return r.rows.map((x) => ({
    id: Number(x.tagihan_id), nomor: String(x.nomor), idPenghuni: String(x.id_penghuni), jenis: String(x.jenis),
    periodeAkhir: x.periode_akhir == null ? null : String(x.periode_akhir),
    total: Number(x.total), dibayar: Number(x.dibayar), sisa: Number(x.sisa), voidPada: x.void_pada == null ? null : String(x.void_pada)
  }));
}

const tolak = (pesan: string): never => { throw new AkuntansiError('INVALID', pesan); };

export async function cekUang(tx: Transaction, p: { kas: number; nominal: number; lampiranId: string }) {
  if (!Number.isSafeInteger(p.nominal) || p.nominal <= 0) tolak('Nominal harus lebih dari Rp0.');
  if (!p.lampiranId) tolak('Lampiran bukti wajib.');
  const a = await tx.execute({ sql: 'SELECT 1 FROM akt_akun WHERE kode = ? AND kas_bank = 1 AND aktif = 1', args: [p.kas] });
  if (!a.rows.length) tolak('Pilih akun kas atau bank.');
}

async function ambil(tx: Transaction, tagihanId: number) {
  const r = await tx.execute({ sql: 'SELECT * FROM akt_tagihan_saldo WHERE tagihan_id = ?', args: [tagihanId] });
  return r.rows[0] ?? tolak('Tagihan tidak ditemukan.');
}

/** invoice_sewa dan sanksi masih dibaca Teman Rara, n8n, dan pengingat. */
async function sinkronLunas(tx: Transaction, tagihanId: number, tanggal: string) {
  const t = await ambil(tx, tagihanId);
  const lunas = Number(t.sisa) === 0;
  if (t.invoice_sewa_id != null) {
    await tx.execute({ sql: 'UPDATE invoice_sewa SET tanggal_pembayaran = ? WHERE id = ?', args: [lunas ? tanggal : null, t.invoice_sewa_id] });
  }
  const sanksi = t.jenis === 'denda' && /^DND-(\d+)$/.exec(String(t.nomor));
  if (sanksi) {
    await tx.execute({
      sql: "UPDATE sanksi_penghuni SET dibayar_pada = ?, status = ? WHERE id = ? AND status <> 'dibatalkan'",
      args: [lunas ? tanggal : null, lunas ? 'selesai' : 'belum_dilaksanakan', Number(sanksi[1])]
    });
  }
}

export async function alokasikan(tx: Transaction, transaksiId: string, tagihanId: number, nominal: number, tanggal: string) {
  await tx.execute({ sql: 'INSERT INTO akt_alokasi (transaksi_id, tagihan_id, nominal) VALUES (?, ?, ?)', args: [transaksiId, tagihanId, nominal] });
  await sinkronLunas(tx, tagihanId, tanggal);
}

/** Pelunasan yang masih berlaku. Nomor kwitansi (NOMOR-Kn) hanya untuk uang masuk, dihitung dari semua penerimaan tagihan itu termasuk yang dibatalkan, jadi tidak pernah dipakai ulang. */
export async function daftarKwitansi(db: Client): Promise<{ transaksiId: string; tagihanId: number; nominal: number; tanggal: string; jenis: string; nomor: string | null }[]> {
  const r = await db.execute(`
    SELECT a.transaksi_id, a.tagihan_id, a.nominal, t.tanggal, t.jenis,
           CASE WHEN t.jenis = 'terima_tagihan'
                THEN g.nomor || '-K' || (SELECT count(*) FROM akt_alokasi x JOIN akt_transaksi xt ON xt.id = x.transaksi_id
                                         WHERE x.tagihan_id = a.tagihan_id AND xt.jenis = 'terima_tagihan' AND x.id <= a.id) END AS nomor
    FROM akt_alokasi a JOIN akt_transaksi t ON t.id = a.transaksi_id JOIN akt_tagihan g ON g.id = a.tagihan_id
    WHERE NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = a.transaksi_id) ORDER BY t.tanggal, a.id`);
  return r.rows.map((x) => ({ transaksiId: String(x.transaksi_id), tagihanId: Number(x.tagihan_id), nominal: Number(x.nominal), tanggal: String(x.tanggal), jenis: String(x.jenis), nomor: x.nomor == null ? null : String(x.nomor) }));
}

interface Terima { id: string; kas: number; tanggal: string; lampiranId: string; oleh: string; hariIni: string }
export type Cicil = { nominal: number; jatuhTempo: string };
type Bagian = { tagihanId: number; nominal: number; /** Rencana cicilan; diisi sekali, pada pembayaran pertama. Baris pertama = uang yang diterima sekarang. */ jadwal?: Cicil[] };

/** Jumlahnya harus pas dengan yang belum dibayar, dan tanggalnya berurutan. */
export function cekJadwal(jadwal: Cicil[], sisa: number, diterima: number, tanggal: string): void {
  if (jadwal.length < 2) tolak('Cicilan minimal dua kali.');
  if (jadwal.some((j) => !Number.isSafeInteger(j.nominal) || j.nominal <= 0)) tolak('Nominal tiap cicilan harus lebih dari Rp0.');
  if (jadwal.reduce((n, j) => n + j.nominal, 0) !== sisa) tolak(`Jumlah seluruh cicilan harus Rp${sisa.toLocaleString('id-ID')}.`);
  if (jadwal[0].nominal !== diterima) tolak('Cicilan pertama harus sama dengan uang yang diterima.');
  jadwal.slice(1).forEach((j, i) => {
    const sebelum = i ? jadwal[i].jatuhTempo : tanggal;
    if (!parseDateISO(j.jatuhTempo) || j.jatuhTempo <= sebelum) tolak('Jatuh tempo cicilan harus berurutan sesudah tanggal bayar.');
  });
}

/** Satu transfer untuk satu atau beberapa tagihan penghuni yang sama, misalnya sewa dan listrik tambahan. */
export async function terimaGabungan(db: Client, p: Terima & { bagian: Bagian[] }): Promise<{ sudahAda: boolean }> {
  if (!parseDateISO(p.tanggal) || p.tanggal > p.hariIni) tolak('Tanggal tidak valid.');
  if (!p.bagian.length || new Set(p.bagian.map((x) => x.tagihanId)).size !== p.bagian.length) tolak('Daftar tagihan tidak valid.');
  return dalamTransaksi(db, async (tx) => {
    const lama = await tx.execute({ sql: 'SELECT tagihan_id, nominal FROM akt_alokasi WHERE transaksi_id = ?', args: [p.id] });
    if (lama.rows.length) {
      const sama = lama.rows.length === p.bagian.length
        && p.bagian.every((x) => lama.rows.some((r) => Number(r.tagihan_id) === x.tagihanId && Number(r.nominal) === x.nominal));
      if (!sama) tolak('Pembayaran ini sudah tersimpan dengan nominal lain.');
      return { sudahAda: true };
    }
    const nama: string[] = [];
    const kwitansi: string[] = [];
    let total = 0;
    let idPenghuni = '';
    for (const x of p.bagian) {
      const t = await ambil(tx, x.tagihanId);
      if (t.void_pada != null) tolak('Tagihan sudah dibatalkan.');
      if (!Number.isSafeInteger(x.nominal) || x.nominal <= 0) tolak('Nominal harus lebih dari Rp0.');
      if (x.nominal > Number(t.sisa)) tolak('Nominal melebihi sisa tagihan.');
      if (idPenghuni && idPenghuni !== String(t.id_penghuni)) tolak('Satu transfer hanya untuk satu penghuni.');
      idPenghuni = String(t.id_penghuni);
      total += x.nominal;
      if (x.jadwal) {
        const ada = await tx.execute({ sql: 'SELECT 1 FROM akt_jadwal_cicilan WHERE tagihan_id = ?', args: [x.tagihanId] });
        if (ada.rows.length) tolak('Jadwal cicilan tagihan ini sudah ada.');
        cekJadwal(x.jadwal, Number(t.sisa), x.nominal, p.tanggal);
        for (const [i, j] of x.jadwal.entries()) {
          await tx.execute({ sql: 'INSERT INTO akt_jadwal_cicilan (tagihan_id, ke, nominal, jatuh_tempo) VALUES (?, ?, ?, ?)', args: [x.tagihanId, i + 1, j.nominal, i ? j.jatuhTempo : p.tanggal] });
        }
      }
      const urut = Number((await tx.execute({
        sql: "SELECT count(*) AS n FROM akt_alokasi x JOIN akt_transaksi xt ON xt.id = x.transaksi_id WHERE x.tagihan_id = ? AND xt.jenis = 'terima_tagihan'",
        args: [x.tagihanId]
      })).rows[0].n) + 1;
      nama.push(`${t.jenis === 'sewa' ? 'sewa' : String(t.jenis).replace('_', ' ')} ${t.nomor}`);
      kwitansi.push(`${t.nomor}-K${urut}`);
    }
    await cekUang(tx, { ...p, nominal: total });
    const kamar = await tx.execute({ sql: 'SELECT no_kamar FROM occupancy_history WHERE id_penghuni = ?', args: [idPenghuni] });
    const baru = await tulisTransaksi(tx, {
      id: p.id, tanggal: p.tanggal, jenis: 'terima_tagihan', oleh: p.oleh, lampiranId: p.lampiranId, idPenghuni,
      keterangan: `Terima ${nama.join(' + ')} kamar ${kamar.rows[0]?.no_kamar ?? '-'} · Kwitansi ${kwitansi.join(', ')}`,
      baris: [{ akun: p.kas, debit: total, kredit: 0 }, { akun: 1003, debit: 0, kredit: total }]
    });
    if (!baru) tolak('Id transaksi sudah dipakai.');
    for (const x of p.bagian) await alokasikan(tx, p.id, x.tagihanId, x.nominal, p.tanggal);
    return { sudahAda: false };
  });
}

export async function terimaPembayaran(db: Client, p: Terima & Bagian): Promise<{ sisa: number; sudahAda: boolean }> {
  const { sudahAda } = await terimaGabungan(db, { ...p, bagian: [{ tagihanId: p.tagihanId, nominal: p.nominal, jadwal: p.jadwal }] });
  const r = await db.execute({ sql: 'SELECT sisa FROM akt_tagihan_saldo WHERE tagihan_id = ?', args: [p.tagihanId] });
  return { sisa: Number(r.rows[0].sisa), sudahAda };
}

/** Kwitansi hasil salinan tidak punya baris sendiri: jurnal riwayatnya (LAMA-*) dicari lewat grup_id invoice di tabel lama. */
async function balikJurnalLama(tx: Transaction, transaksiId: string, p: { alasan: string; oleh: string; hariIni: string }) {
  const inv = await tx.execute({ sql: 'SELECT no_inv FROM invoice_sewa WHERE id = ?', args: [Number(transaksiId.slice('BAYARLAMA-'.length))] });
  const lama = inv.rows[0] ? await tx.execute({ sql: 'SELECT id FROM jurnal_transaksi WHERE grup_id = ? ORDER BY id', args: [String(inv.rows[0].no_inv)] }) : { rows: [] };
  if (!lama.rows.length) tolak('Jurnal riwayat invoice ini tidak terhubung. Koreksi lewat penyesuaian.');
  for (const x of lama.rows) {
    const id = `LAMA-${x.id}`;
    const ada = await tx.execute({ sql: 'SELECT 1 FROM akt_transaksi t WHERE t.id = ? AND NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = t.id)', args: [id] });
    if (ada.rows.length) await balikTransaksi(tx, id, p);
  }
}

export async function voidKwitansi(db: Client, p: { transaksiId: string; alasan: string; oleh: string; hariIni: string }): Promise<void> {
  await dalamTransaksi(db, async (tx) => {
    const r = await tx.execute({
      sql: `SELECT a.tagihan_id FROM akt_alokasi a JOIN akt_transaksi t ON t.id = a.transaksi_id
            WHERE t.id = ? AND t.jenis IN ('terima_tagihan', 'potong_dp')`,
      args: [p.transaksiId]
    });
    if (!r.rows.length) tolak('Kwitansi tidak ditemukan.');
    if (p.transaksiId.startsWith('BAYARLAMA-')) await balikJurnalLama(tx, p.transaksiId, p);
    await balikTransaksi(tx, p.transaksiId, p);
    for (const x of r.rows) await sinkronLunas(tx, Number(x.tagihan_id), p.hariIni);
  });
}

type Batal = { tagihanId: number; alasan: string; oleh: string; hariIni: string };

export const voidTagihan = (db: Client, p: Batal): Promise<void> => dalamTransaksi(db, (tx) => voidTagihanTx(tx, p));

export async function voidTagihanTx(tx: Transaction, p: Batal): Promise<void> {
  const t = await ambil(tx, p.tagihanId);
  if (t.void_pada != null) throw new AkuntansiError('SUDAH_BATAL', 'Tagihan sudah dibatalkan.');
  if (Number(t.dibayar) > 0) tolak('Batalkan kwitansinya dulu.');
  const kepala = `TAG-${t.nomor}`;
  const jurnal = await tx.execute({
    sql: 'SELECT id FROM akt_transaksi WHERE membalik_id IS NULL AND (id = ? OR substr(id, 1, ?) = ?)',
    args: [kepala, kepala.length + 2, `${kepala}-A`]
  });
  for (const x of jurnal.rows) await balikTransaksi(tx, String(x.id), p);
  await tx.execute({ sql: 'UPDATE akt_tagihan SET void_pada = ?, void_alasan = ? WHERE id = ?', args: [p.hariIni, p.alasan.trim(), p.tagihanId] });
  if (t.invoice_sewa_id != null) {
    await tx.execute({
      sql: 'UPDATE invoice_sewa SET void_pada = ?, void_oleh = ?, void_alasan = ? WHERE id = ?',
      args: [p.hariIni, p.oleh, p.alasan.trim(), t.invoice_sewa_id]
    });
  }
}
