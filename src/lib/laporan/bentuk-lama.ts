/* Buku baru (akt_*) dalam bentuk tabel lama (coa, jurnal_transaksi, payment), untuk pembaca yang belum diubah (dashboard). */
import type { Client } from '@libsql/client';
import { barisLaporan, type AkunBaru } from './sumber';

type Konek = Pick<Client, 'execute'>;

export async function coaBentukLama(db: Konek) {
  const r = await db.execute('SELECT kode, nama, kelompok, saldo_normal, arus_kas, kas_bank, induk_kode FROM akt_akun ORDER BY kode');
  return r.rows.map((x) => {
    const a: AkunBaru = { kode: Number(x.kode), kelompok: String(x.kelompok), kas_bank: Number(x.kas_bank), induk_kode: x.induk_kode == null ? null : Number(x.induk_kode), arus_kas: String(x.arus_kas) };
    const b = barisLaporan(a);
    return { kode: a.kode, nama_akun: String(x.nama), tipe_akun: b.tipe, saldo_normal: String(x.saldo_normal), kategori_arus_kas: a.arus_kas, grup_laporan: b.grup };
  });
}

/** Satu transaksi berbaris banyak dipecah jadi pasangan debit-kredit yang jumlahnya sama dengan aslinya. */
export async function jurnalBentukLama(db: Konek) {
  const r = await db.execute(`SELECT t.id, t.tanggal, t.keterangan, t.kategori, j.akun_kode, j.debit, j.kredit
                              FROM akt_transaksi t JOIN akt_jurnal j ON j.transaksi_id = t.id ORDER BY t.tanggal, t.id, j.id`);
  const hasil: { id: string; tanggal: string; akun_debit_kode: number; akun_kredit_kode: number; nominal: number; keterangan: string; kategori: string }[] = [];
  const grup = new Map<string, typeof r.rows>();
  let n = 0;
  for (const x of r.rows) grup.set(String(x.id), [...(grup.get(String(x.id)) ?? []), x]);
  for (const [id, baris] of grup) {
    const debit = baris.filter((x) => Number(x.debit) > 0).map((x) => ({ akun: Number(x.akun_kode), sisa: Number(x.debit) }));
    const kredit = baris.filter((x) => Number(x.kredit) > 0).map((x) => ({ akun: Number(x.akun_kode), sisa: Number(x.kredit) }));
    let [i, k] = [0, 0];
    n = 0;
    while (i < debit.length && k < kredit.length) {
      const nominal = Math.min(debit[i].sisa, kredit[k].sisa);
      hasil.push({ id: n++ ? `${id}#${n}` : id, tanggal: String(baris[0].tanggal), akun_debit_kode: debit[i].akun, akun_kredit_kode: kredit[k].akun, nominal, keterangan: String(baris[0].keterangan), kategori: String(baris[0].kategori) });
      debit[i].sisa -= nominal;
      kredit[k].sisa -= nominal;
      if (!debit[i].sisa) i++;
      if (!kredit[k].sisa) k++;
    }
  }
  return hasil;
}

/** Hanya tagihan sewa yang sudah lunas: pembaca lama memakai periode_akhir sebagai "lunas sampai". */
export async function paymentBentukLama(db: Konek) {
  const r = await db.execute(`SELECT t.nomor, t.id_penghuni, t.periode_awal, t.periode_akhir, t.invoice_sewa_id, s.dibayar,
      (SELECT MAX(x.tanggal) FROM akt_alokasi a JOIN akt_transaksi x ON x.id = a.transaksi_id
        WHERE a.tagihan_id = t.id AND NOT EXISTS (SELECT 1 FROM akt_transaksi z WHERE z.membalik_id = x.id)) AS tgl
    FROM akt_tagihan t JOIN akt_tagihan_saldo s ON s.tagihan_id = t.id
    WHERE t.jenis = 'sewa' AND t.void_pada IS NULL AND s.sisa = 0 ORDER BY t.id`);
  return r.rows.map((x) => ({
    id_payment: String(x.nomor), id_penghuni: String(x.id_penghuni), invoice_sewa_id: x.invoice_sewa_id == null ? null : Number(x.invoice_sewa_id),
    periode_awal: x.periode_awal == null ? null : String(x.periode_awal), periode_akhir: x.periode_akhir == null ? null : String(x.periode_akhir),
    amount: Number(x.dibayar), payment_date: x.tgl == null ? null : String(x.tgl), payment_method: null, status: 'Paid', notes: null
  }));
}

/** Transaksi non-sewa untuk daftar dashboard: arah uang menentukan Pendapatan/Pengeluaran; tanpa uang, aturan lama dari keterangan. */
export async function transaksiBentukLama(db: Konek) {
  const r = await db.execute(`SELECT t.tanggal, t.keterangan, SUM(j.debit) AS bruto,
      SUM(CASE WHEN a.kas_bank = 1 THEN j.debit - j.kredit ELSE 0 END) AS kas, SUM(a.kas_bank) AS nkas
    FROM akt_transaksi t JOIN akt_jurnal j ON j.transaksi_id = t.id JOIN akt_akun a ON a.kode = j.akun_kode
    WHERE t.jenis NOT IN ('tagihan_terbit', 'akui_pendapatan', 'amortisasi', 'susut', 'potong_dp', 'nilai_awal', 'pemakaian')
      AND t.keterangan NOT LIKE 'Pengakuan%' AND t.keterangan NOT LIKE 'Amortisasi bln-%'
    GROUP BY t.id ORDER BY t.tanggal DESC, t.id DESC LIMIT 500`);
  return r.rows.flatMap((x) => {
    const kas = Number(x.kas), keterangan = String(x.keterangan);
    if (Number(x.nkas) > 0 && kas === 0) return [];
    const pendapatan = Number(x.nkas) > 0 ? kas > 0 : /^(terima sewa|diskon sewa|pelunasan|pemasukan)/i.test(keterangan);
    return [{ tanggal: String(x.tanggal), keterangan, nominal: Number(x.nkas) > 0 ? Math.abs(kas) : Number(x.bruto), pendapatan }];
  });
}
