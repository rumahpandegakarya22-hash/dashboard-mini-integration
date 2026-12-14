/* Penyusutan alat inventaris ke buku baru: garis lurus, nilai sisa 0, umur per alat. */
import type { Client } from '@libsql/client';
import { siapkanSkemaNota } from '../inventory-nota';
import { dalamTransaksi, tanggalTerbuka, tulisTransaksi } from './posting';

const akhirBulan = (periode: string) => {
  const [y, m] = periode.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const bulanBerikut = (periode: string) => {
  const [y, m] = periode.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
};

export async function susutkanAlat(db: Client, inv: Client, sampaiPeriode: string): Promise<{ diposting: number }> {
  await siapkanSkemaNota(inv);
  const alat = (await inv.execute(
    'SELECT id, nama, harga_beli, tanggal_beli, umur_bulan FROM alat_inventaris WHERE harga_beli > 0 AND umur_bulan > 0 AND tanggal_beli IS NOT NULL AND aset_tetap_id IS NULL'
  )).rows;
  // Hanya alat yang sudah dikapitalisasi (punya akun) yang disusutkan.
  const dikapital = new Set((await db.execute("SELECT sumber_ref FROM akt_akun WHERE sumber_ref LIKE 'alat:%'")).rows.map((r) => String(r.sumber_ref)));
  let diposting = 0;

  for (const a of alat) {
    if (!dikapital.has(`alat:${a.id}`)) continue;
    const awalan = `SUSUT-ALAT-${a.id}-`;
    const catatan = (await db.execute({
      sql: `SELECT t.id, t.tanggal, COALESCE(SUM(j.kredit), 0) AS n FROM akt_transaksi t LEFT JOIN akt_jurnal j ON j.transaksi_id = t.id AND j.akun_kode = 1592
            WHERE t.id = ? OR substr(t.id, 1, ?) = ? GROUP BY t.id`,
      args: [`AWAL-alat-${a.id}`, awalan.length, awalan]
    })).rows;
    const ada = new Set(catatan.map((r) => String(r.id)));
    let terkumpul = catatan.reduce((n, r) => n + Number(r.n), 0);
    const awal = catatan.find((r) => String(r.id).startsWith('AWAL-'));
    const beli = String(a.tanggal_beli).slice(0, 7);
    // Bulan sebelum nilai awal sudah masuk akumulasinya.
    let periode = awal && String(awal.tanggal).slice(0, 7) > beli ? String(awal.tanggal).slice(0, 7) : beli;
    const total = Number(a.harga_beli);
    const per = Math.floor(total / Number(a.umur_bulan));

    for (; periode <= sampaiPeriode && terkumpul < total; periode = bulanBerikut(periode)) {
      const id = `${awalan}${periode}`;
      if (ada.has(id)) continue;
      const sisa = total - terkumpul;
      const nominal = sisa - per < per ? sisa : per;
      await dalamTransaksi(db, async (tx) => tulisTransaksi(tx, {
        id, tanggal: await tanggalTerbuka(tx, akhirBulan(periode)), jenis: 'susut', oleh: 'sistem', kategori: 'Non-Operasional',
        keterangan: `Penyusutan ${a.nama} ${periode}`,
        baris: [{ akun: 5007, debit: nominal, kredit: 0 }, { akun: 1592, debit: 0, kredit: nominal }]
      }));
      terkumpul += nominal;
      diposting++;
    }
  }
  return { diposting };
}

export async function alatBelumLengkap(inv: Client): Promise<{ id: number; nama: string }[]> {
  await siapkanSkemaNota(inv);
  const r = await inv.execute('SELECT id, nama FROM alat_inventaris WHERE aset_tetap_id IS NULL AND (harga_beli IS NULL OR umur_bulan IS NULL) ORDER BY nama');
  return r.rows.map((x) => ({ id: Number(x.id), nama: String(x.nama) }));
}
