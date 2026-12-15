/* Salin riwayat jurnal_transaksi ke buku baru: satu baris lama = satu transaksi berbaris dua. Tabel lama hanya dibaca. */
import type { Client, Transaction } from '@libsql/client';

type Konek = Pick<Client, 'execute'>;

export const PETA_AKUN: Record<number, number> = {
  1103: 1002, 1202: 1502, 1252: 1505, 1902: 1594, 2104: 2004, 2105: 2004,
  4101: 4001, 5101: 5001, 5102: 5003, 5104: 5006, 5127: 5005, 5129: 4901, 6102: 5007,
  1170: 1005, 1901: 1591, 1903: 1593, 1904: 1592, 4102: 4005, 6101: 5007, 6103: 5007, 6104: 5007
};

const DEPOSIT = /^(DEP|DEPKEM|DEPPOT|DENDA)-/;
/** 2104 lama memuat DP dan deposit jaminan; yang ber-grup_id deposit/denda pindah ke 2005. */
export const akunBaru = (b: { grupId: string }, kode: number) => (kode === 2104 && DEPOSIT.test(b.grupId) ? 2005 : PETA_AKUN[kode]);

interface BarisLama {
  id: number; tanggal: string; debit: number; kredit: number; nominal: number; keterangan: string; kategori: string;
  grupId: string; ketBaru: string; galatNama: string[];
}

interface Orang { id: string; nama: string; kamar: string; mulai: string; selesai: string }

const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function bacaOrang(db: Konek): Promise<Orang[]> {
  const r = await db.execute(`SELECT id_penghuni id, nama, no_kamar kamar, tanggal_mulai mulai, COALESCE(tanggal_selesasi, '9999-12-31') selesai FROM occupancy_history
    UNION SELECT id_penghuni, nama, no_kamar, '0000-00-00', '9999-12-31' FROM invoice_sewa WHERE id_penghuni IS NOT NULL
    UNION SELECT id_penghuni, nama, no_kamar, '0000-00-00', '9999-12-31' FROM invoice_dp WHERE id_penghuni IS NOT NULL
    UNION SELECT id_penghuni, nama_penyewa, CAST(kamar_no AS TEXT), '0000-00-00', '9999-12-31' FROM booking WHERE id_penghuni IS NOT NULL AND nama_penyewa IS NOT NULL`);
  return r.rows.map((x) => ({ id: String(x.id), nama: String(x.nama).trim(), kamar: String(x.kamar ?? ''), mulai: String(x.mulai), selesai: String(x.selesai) })).filter((o) => o.nama.length >= 3);
}

/** Nama penghuni di keterangan diganti id_penghuni. Nama kembar dipilah lewat nomor kamar lalu tanggal; masih kembar = galat. */
export function samarkan(keterangan: string, tanggal: string, orang: Orang[]): { teks: string; galat: string[] } {
  const galat: string[] = [];
  const perNama = new Map<string, Orang[]>();
  for (const o of orang) perNama.set(o.nama, [...(perNama.get(o.nama) ?? []), o]);
  const kamar = /\bKTD\s*(\d+)/.exec(keterangan)?.[1];
  let teks = keterangan;
  const penanda: string[] = [];
  for (const nama of [...perNama.keys()].sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc(nama)}(?![\\p{L}\\p{N}])`, 'gu');
    if (!re.test(teks)) continue;
    let cocok = perNama.get(nama)!;
    const ids = new Set(cocok.map((o) => o.id));
    if (ids.size > 1 && kamar) cocok = cocok.filter((o) => o.kamar === kamar);
    if (new Set(cocok.map((o) => o.id)).size > 1) cocok = cocok.filter((o) => o.mulai <= tanggal && tanggal <= o.selesai);
    const pilih = [...new Set(cocok.map((o) => o.id))];
    if (pilih.length !== 1) { galat.push(`nama "${nama}" cocok dengan ${[...ids].sort().join(', ')}, pilih satu`); continue; }
    penanda.push(pilih[0]);
    teks = teks.replace(re, `\u0000${penanda.length - 1}\u0000`);
  }
  return { teks: teks.replace(/\u0000(\d+)\u0000/g, (_, i) => penanda[Number(i)]), galat };
}

export async function bacaLama(db: Konek): Promise<BarisLama[]> {
  const r = await db.execute('SELECT id, tanggal, akun_debit_kode, akun_kredit_kode, nominal, keterangan, kategori, grup_id FROM jurnal_transaksi ORDER BY id');
  const orang = await bacaOrang(db);
  return r.rows.map((x) => {
    const keterangan = String(x.keterangan ?? ''), tanggal = String(x.tanggal ?? '');
    const { teks, galat } = samarkan(keterangan, tanggal, orang);
    return {
      id: Number(x.id), tanggal, debit: Number(x.akun_debit_kode), kredit: Number(x.akun_kredit_kode),
      nominal: Number(x.nominal), keterangan, kategori: String(x.kategori ?? ''), grupId: String(x.grup_id ?? ''), ketBaru: teks, galatNama: galat
    };
  });
}

/** Kode akun yang belum ada petanya, dengan nama dan jumlah barisnya (untuk dry-run). */
export async function akunTakDikenal(db: Konek): Promise<{ kode: number; nama: string; baris: number }[]> {
  const hitung = new Map<number, number>();
  for (const b of await bacaLama(db)) for (const k of [b.debit, b.kredit]) if (!PETA_AKUN[k]) hitung.set(k, (hitung.get(k) ?? 0) + 1);
  const nama = new Map((await db.execute('SELECT kode, nama_akun FROM coa')).rows.map((r) => [Number(r.kode), String(r.nama_akun)]));
  return [...hitung].map(([kode, baris]) => ({ kode, nama: nama.get(kode) ?? '(tidak ada di coa)', baris })).sort((a, b) => a.kode - b.kode);
}

/** Alasan baris tidak boleh disalin. Tidak ada tebakan: satu saja ada, semuanya berhenti. */
export function masalah(baris: BarisLama[]): string[] {
  return baris.flatMap((b) => {
    const galat: string[] = [];
    for (const kode of [b.debit, b.kredit]) {
      if (!PETA_AKUN[kode]) galat.push(`baris ${b.id}: akun ${kode || '(kosong)'} tidak dikenal`);
      // 2104 di data lama hanya DP. Deposit jaminan harus ke 2005, bukan 2004.
      if (kode === 2104 && !DEPOSIT.test(b.grupId) && !/^(Terima|Pemakaian) DP/.test(b.keterangan)) galat.push(`baris ${b.id}: akun 2104 bukan DP ("${b.keterangan}")`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.tanggal)) galat.push(`baris ${b.id}: tanggal "${b.tanggal}" tidak valid`);
    if (!Number.isInteger(b.nominal) || b.nominal <= 0) galat.push(`baris ${b.id}: nominal ${b.nominal} tidak valid`);
    if (b.kategori !== 'Operasional' && b.kategori !== 'Non-Operasional') galat.push(`baris ${b.id}: kategori "${b.kategori}" tidak dikenal`);
    for (const g of b.galatNama) galat.push(`baris ${b.id}: ${g}`);
    return galat;
  });
}

export async function salinRiwayat(db: Client, opsi: { sebelumPeriksa?: (tx: Transaction) => Promise<void> } = {}): Promise<{ disalin: number; dilewati: number }> {
  const baris = await bacaLama(db);
  const galat = masalah(baris);
  if (galat.length) throw new Error(`Penyalinan dibatalkan, ${galat.length} masalah:\n${galat.slice(0, 20).join('\n')}`);

  const tx = await db.transaction('write');
  try {
    const saldo = await tx.execute("SELECT 1 FROM akt_transaksi t WHERE t.jenis = 'saldo_awal' AND t.membalik_id IS NULL AND NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = t.id) LIMIT 1");
    if (saldo.rows.length) throw new Error('Penyalinan dibatalkan: ada saldo awal yang belum dibatalkan, saldonya akan terhitung dua kali.');
    const ada = new Set((await tx.execute("SELECT id FROM akt_transaksi WHERE id LIKE 'LAMA-%'")).rows.map((r) => String(r.id)));
    let disalin = 0;
    for (const b of baris) {
      const id = `LAMA-${b.id}`;
      if (ada.has(id)) continue;
      await tx.execute({
        sql: "INSERT INTO akt_transaksi (id, tanggal, jenis, keterangan, kategori, sumber, dibuat_oleh) VALUES (?, ?, 'riwayat', ?, ?, 'sistem', 'salin-riwayat')",
        args: [id, b.tanggal, b.ketBaru, b.kategori]
      });
      await tx.execute({
        sql: 'INSERT INTO akt_jurnal (transaksi_id, akun_kode, debit, kredit) VALUES (?, ?, ?, 0), (?, ?, 0, ?)',
        args: [id, akunBaru(b, b.debit), b.nominal, id, akunBaru(b, b.kredit), b.nominal]
      });
      disalin++;
    }
    await opsi.sebelumPeriksa?.(tx);
    const selisih = [...(await bandingkanBaris(tx)), ...(await bandingkan(tx)).map((x) => `akun ${x.akun} bulan ${x.bulan}: lama ${x.lama} baru ${x.baru}`)];
    const timpang = Number((await tx.execute('SELECT count(*) c FROM akt_transaksi_timpang')).rows[0].c);
    if (timpang) selisih.push(`${timpang} transaksi timpang`);
    if (selisih.length) throw new Error(`Penyalinan dibatalkan, hasil salinan tidak sama dengan data lama (${selisih.length} selisih):\n${selisih.slice(0, 20).join('\n')}`);
    await tx.commit();
    return { disalin, dilewati: baris.length - disalin };
  } catch (e) {
    await tx.rollback().catch(() => {});
    throw e;
  } finally {
    tx.close();
  }
}

type Mutasi = [debit: number, kredit: number];

/** Selisih mutasi per akun per bulan antara jurnal lama (sudah dipetakan) dan salinannya. Kosong = cocok. */
export async function bandingkan(db: Konek): Promise<{ akun: number; bulan: string; lama: Mutasi; baru: Mutasi }[]> {
  const peta = new Map<string, { lama: Mutasi; baru: Mutasi }>();
  const ambil = (akun: number, bulan: string) => {
    const k = `${bulan}|${akun}`;
    const v = peta.get(k) ?? { lama: [0, 0] as Mutasi, baru: [0, 0] as Mutasi };
    peta.set(k, v);
    return v;
  };
  for (const b of await bacaLama(db)) {
    const bulan = b.tanggal.slice(0, 7);
    ambil(akunBaru(b, b.debit) ?? b.debit, bulan).lama[0] += b.nominal;
    ambil(akunBaru(b, b.kredit) ?? b.kredit, bulan).lama[1] += b.nominal;
  }
  const r = await db.execute(`SELECT j.akun_kode AS akun, substr(t.tanggal, 1, 7) AS bulan, SUM(j.debit) AS d, SUM(j.kredit) AS k
                              FROM akt_jurnal j JOIN akt_transaksi t ON t.id = j.transaksi_id
                              WHERE t.id LIKE 'LAMA-%' GROUP BY 1, 2`);
  for (const x of r.rows) ambil(Number(x.akun), String(x.bulan)).baru = [Number(x.d), Number(x.k)];
  return [...peta.entries()]
    .filter(([, v]) => v.lama[0] !== v.baru[0] || v.lama[1] !== v.baru[1])
    .map(([k, v]) => ({ bulan: k.split('|')[0], akun: Number(k.split('|')[1]), ...v }))
    .sort((a, b) => a.bulan.localeCompare(b.bulan) || a.akun - b.akun)
    .map(({ akun, bulan, lama, baru }) => ({ akun, bulan, lama, baru }));
}

/** Pemeriksaan per baris: tanggal, kategori, keterangan, akun, dan nominal tiap LAMA-<id>; tidak boleh ada LAMA- tanpa baris asal. */
export async function bandingkanBaris(db: Konek): Promise<string[]> {
  const lama = new Map((await bacaLama(db)).map((b) => [`LAMA-${b.id}`, b]));
  const baru = new Map<string, { tanggal: string; kategori: string; keterangan: string; debit: [number, number][]; kredit: [number, number][] }>();
  const r = await db.execute(`SELECT t.id, t.tanggal, t.kategori, t.keterangan, j.akun_kode, j.debit, j.kredit FROM akt_transaksi t JOIN akt_jurnal j ON j.transaksi_id = t.id WHERE t.id LIKE 'LAMA-%'`);
  for (const x of r.rows) {
    const k = String(x.id);
    const v = baru.get(k) ?? { tanggal: String(x.tanggal), kategori: String(x.kategori), keterangan: String(x.keterangan), debit: [], kredit: [] };
    if (Number(x.debit) > 0) v.debit.push([Number(x.akun_kode), Number(x.debit)]);
    if (Number(x.kredit) > 0) v.kredit.push([Number(x.akun_kode), Number(x.kredit)]);
    baru.set(k, v);
  }
  const galat: string[] = [];
  for (const id of baru.keys()) if (!lama.has(id)) galat.push(`${id}: tidak ada baris asal`);
  for (const [id, b] of lama) {
    const v = baru.get(id);
    if (!v) continue;
    const sama = v.tanggal === b.tanggal && v.kategori === b.kategori && v.keterangan === b.ketBaru
      && v.debit.length === 1 && v.kredit.length === 1
      && v.debit[0][0] === akunBaru(b, b.debit) && v.debit[0][1] === b.nominal
      && v.kredit[0][0] === akunBaru(b, b.kredit) && v.kredit[0][1] === b.nominal;
    if (!sama) galat.push(`${id}: tidak sama dengan baris asal`);
  }
  return galat;
}
