/* Salin riwayat jurnal_transaksi ke buku baru: satu baris lama = satu transaksi berbaris dua. Tabel lama hanya dibaca. */
import type { Client } from '@libsql/client';

export const PETA_AKUN: Record<number, number> = {
  1103: 1002, 1202: 1502, 1252: 1505, 1902: 1594, 2104: 2004, 2105: 2004,
  4101: 4001, 5101: 5001, 5102: 5003, 5104: 5006, 5127: 5005, 5129: 4901, 6102: 5007
};

interface BarisLama { id: number; tanggal: string; debit: number; kredit: number; nominal: number; keterangan: string; kategori: string }

export async function bacaLama(db: Client): Promise<BarisLama[]> {
  const r = await db.execute('SELECT id, tanggal, akun_debit_kode, akun_kredit_kode, nominal, keterangan, kategori FROM jurnal_transaksi ORDER BY id');
  return r.rows.map((x) => ({
    id: Number(x.id), tanggal: String(x.tanggal ?? ''), debit: Number(x.akun_debit_kode), kredit: Number(x.akun_kredit_kode),
    nominal: Number(x.nominal), keterangan: String(x.keterangan ?? ''), kategori: String(x.kategori ?? '')
  }));
}

/** Alasan baris tidak boleh disalin. Tidak ada tebakan: satu saja ada, semuanya berhenti. */
export function masalah(baris: BarisLama[]): string[] {
  return baris.flatMap((b) => {
    const galat: string[] = [];
    for (const kode of [b.debit, b.kredit]) {
      if (!PETA_AKUN[kode]) galat.push(`baris ${b.id}: akun ${kode || '(kosong)'} tidak dikenal`);
      // 2104 di data lama hanya DP. Deposit jaminan harus ke 2005, bukan 2004.
      if (kode === 2104 && !/^(Terima|Pemakaian) DP/.test(b.keterangan)) galat.push(`baris ${b.id}: akun 2104 bukan DP ("${b.keterangan}")`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.tanggal)) galat.push(`baris ${b.id}: tanggal "${b.tanggal}" tidak valid`);
    if (!Number.isInteger(b.nominal) || b.nominal <= 0) galat.push(`baris ${b.id}: nominal ${b.nominal} tidak valid`);
    if (b.kategori !== 'Operasional' && b.kategori !== 'Non-Operasional') galat.push(`baris ${b.id}: kategori "${b.kategori}" tidak dikenal`);
    return galat;
  });
}

export async function salinRiwayat(db: Client): Promise<{ disalin: number; dilewati: number }> {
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
        args: [id, b.tanggal, b.keterangan, b.kategori]
      });
      await tx.execute({
        sql: 'INSERT INTO akt_jurnal (transaksi_id, akun_kode, debit, kredit) VALUES (?, ?, ?, 0), (?, ?, 0, ?)',
        args: [id, PETA_AKUN[b.debit], b.nominal, id, PETA_AKUN[b.kredit], b.nominal]
      });
      disalin++;
    }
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
export async function bandingkan(db: Client): Promise<{ akun: number; bulan: string; lama: Mutasi; baru: Mutasi }[]> {
  const peta = new Map<string, { lama: Mutasi; baru: Mutasi }>();
  const ambil = (akun: number, bulan: string) => {
    const k = `${bulan}|${akun}`;
    const v = peta.get(k) ?? { lama: [0, 0] as Mutasi, baru: [0, 0] as Mutasi };
    peta.set(k, v);
    return v;
  };
  for (const b of await bacaLama(db)) {
    const bulan = b.tanggal.slice(0, 7);
    ambil(PETA_AKUN[b.debit] ?? b.debit, bulan).lama[0] += b.nominal;
    ambil(PETA_AKUN[b.kredit] ?? b.kredit, bulan).lama[1] += b.nominal;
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
