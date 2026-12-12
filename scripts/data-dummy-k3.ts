/* Data dummy Pelanggaran Peraturan & Kecelakaan Kerja, ditandai dicatat_oleh = 'data-dummy'.
   Isi:   npx tsx scripts/data-dummy-k3.ts
   Hapus: npx tsx scripts/data-dummy-k3.ts --hapus */
import './_env';
import { turso } from '../src/lib/core/turso';
import { catat } from '../src/lib/poin/layanan';

const TANDA = 'data-dummy';
const db = turso();
const hariLalu = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

async function main() {
  if (process.argv.includes('--hapus')) {
    for (const t of ['pelanggaran_peraturan', 'kecelakaan_kerja']) {
      const r = await db.execute({ sql: `DELETE FROM ${t} WHERE dicatat_oleh = ?`, args: [TANDA] });
      console.log(t, 'dihapus:', r.rowsAffected);
    }
    return;
  }

  const ada = async (t: string) =>
    Number((await db.execute({ sql: `SELECT COUNT(*) n FROM ${t} WHERE dicatat_oleh = ?`, args: [TANDA] })).rows[0].n) > 0;

  if (!(await ada('pelanggaran_peraturan'))) {
    const penghuni = (await db.execute('SELECT id_penghuni FROM active_tenant ORDER BY no_kamar LIMIT 5')).rows.map((r) => String(r.id_penghuni));
    const contoh = [
      { kode: 'R1', area: 'Dapur', deskripsi: 'Piring kotor ditinggal semalam di bak cuci.', hari: 2 },
      { kode: 'R3', area: 'Ruang bersama', deskripsi: 'Sisa makanan tidak dibuang.', hari: 6 },
      { kode: 'S3', area: 'Gerbang depan', deskripsi: 'Gerbang tidak dikunci setelah pulang pukul 23.10.', hari: 11 },
      { kode: 'S5', area: 'Lantai 2', deskripsi: 'Musik keras pukul 23.00 setelah diingatkan sekali.', hari: 19 },
      { kode: 'S2', area: 'Dapur', deskripsi: 'Kompor ditinggal menyala saat memasak air.', hari: 27 }
    ];
    for (const [i, c] of contoh.entries()) {
      const id = penghuni[i % penghuni.length];
      await catat(
        { idPenghuni: id, kode: c.kode, tanggal: hariLalu(c.hari), jam: '', area: c.area, deskripsi: c.deskripsi, tindakan: 'Ditegur lisan', buktiUrl: '', saksi: 'Saksi dummy', jumlahSatuan: 0 },
        TANDA,
        { db, kini: new Date().toISOString() }
      );
    }
    console.log('pelanggaran_peraturan diisi:', contoh.length);
  }

  if (!(await ada('kecelakaan_kerja'))) {
    const contoh = [
      [4, 'Tangga lantai 2', 'Petugas Dummy A', 'Terpeleset saat mengepel karena lantai masih basah.', 'Dikompres, pasang tanda lantai basah.'],
      [15, 'Dapur', 'Petugas Dummy B', 'Tangan tergores pisau saat membersihkan rak.', 'Luka dibersihkan dan diplester.'],
      [33, 'Area jemuran', 'Petugas Dummy C', 'Tersandung selang air, lutut lecet.', 'Selang digulung, luka diobati.']
    ] as const;
    for (const [hari, lokasi, petugas, kronologi, tindakan] of contoh) {
      await db.execute({
        sql: 'INSERT INTO kecelakaan_kerja (tanggal, lokasi, petugas, kronologi, tindakan, dicatat_oleh) VALUES (?, ?, ?, ?, ?, ?)',
        args: [hariLalu(hari), lokasi, petugas, kronologi, tindakan, TANDA]
      });
    }
    console.log('kecelakaan_kerja diisi:', contoh.length);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
