import type { Client } from '@libsql/client';
import { turso } from '@/lib/core/turso';
import { bukuBaru } from '@/lib/laporan/sumber';
import { nowWib } from '@/lib/core/validate';
import { susunBebanDimuka, type BarisJurnalDimuka, type ItemBebanDimuka } from './beban-dimuka';

/**
 * Baca paket beban dimuka dari jurnal. Baris yang sudah di-void (asli maupun pembaliknya) tidak ikut,
 * sehingga paket yang dibatalkan hilang dari daftar dan paket koreksinya tampil sebagai item baru.
 */
/** Buku baru: paket = transaksi beban_dimuka, jadwalnya = anak AMT-<id>-<n> yang belum dibalik. */
export async function bebanDimukaBaru(db: Pick<Client, 'execute'>): Promise<BarisJurnalDimuka[]> {
  const BELUM = 'NOT EXISTS (SELECT 1 FROM akt_transaksi r WHERE r.membalik_id = t.id)';
  const induk = await db.execute(`SELECT t.id, t.tanggal, t.keterangan, (SELECT SUM(debit) FROM akt_jurnal WHERE transaksi_id = t.id) AS nominal
                                  FROM akt_transaksi t WHERE t.jenis = 'beban_dimuka' AND t.membalik_id IS NULL AND ${BELUM}`);
  const anak = await db.execute(`SELECT t.id, t.tanggal, t.keterangan, a.nama, j.debit AS nominal FROM akt_transaksi t
                                 JOIN akt_jurnal j ON j.transaksi_id = t.id AND j.debit > 0 JOIN akt_akun a ON a.kode = j.akun_kode
                                 WHERE t.jenis = 'amortisasi' AND t.membalik_id IS NULL AND ${BELUM}`);
  const jumlah = new Map<string, number>();
  const jadwal: BarisJurnalDimuka[] = [];
  for (const x of anak.rows) {
    const id = String(x.id).replace(/^AMT-(.*)-\d+$/, '$1');
    jumlah.set(id, Number(/bln-\d+\/(\d+)/.exec(String(x.keterangan))?.[1] ?? 0));
    jadwal.push({ tanggal: String(x.tanggal), akunDebit: String(x.nama), akunKredit: '', nominal: Number(x.nominal), keterangan: String(x.keterangan), grupId: id });
  }
  const bayar: BarisJurnalDimuka[] = induk.rows.filter((x) => jumlah.has(String(x.id))).map((x) => ({
    tanggal: String(x.tanggal), akunDebit: '', akunKredit: '', nominal: Number(x.nominal), keterangan: `Bayar dimuka ${jumlah.get(String(x.id))} bln: ${x.keterangan}`, grupId: String(x.id)
  }));
  return [...bayar, ...jadwal];
}

export async function loadBebanDimuka(): Promise<ItemBebanDimuka[]> {
  try {
    if (bukuBaru()) return susunBebanDimuka(await bebanDimukaBaru(turso()), nowWib().slice(0, 10));
    const rs = await turso().execute(
      `SELECT j.tanggal, d.nama_akun AS debit, k.nama_akun AS kredit, j.nominal, j.keterangan, j.grup_id
       FROM jurnal_transaksi j
       LEFT JOIN coa d ON d.kode = j.akun_debit_kode
       LEFT JOIN coa k ON k.kode = j.akun_kredit_kode
       WHERE j.grup_id IN (SELECT grup_id FROM jurnal_transaksi WHERE keterangan LIKE 'Bayar dimuka%' AND grup_id IS NOT NULL)
         AND j.dibalik_oleh IS NULL AND j.void_dari IS NULL`
    );
    const rows: BarisJurnalDimuka[] = rs.rows.map((r) => ({
      tanggal: String(r.tanggal ?? '').slice(0, 10),
      akunDebit: String(r.debit ?? ''),
      akunKredit: String(r.kredit ?? ''),
      nominal: Number(r.nominal) || 0,
      keterangan: String(r.keterangan ?? ''),
      grupId: String(r.grup_id ?? '')
    }));
    return susunBebanDimuka(rows, nowWib().slice(0, 10));
  } catch (e) {
    console.error('[dashboard] gagal baca beban dimuka:', e);
    return [];
  }
}
