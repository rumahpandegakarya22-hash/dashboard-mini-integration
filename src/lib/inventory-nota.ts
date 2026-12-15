/* Nota pembelian multi-baris (bahan dan alat) di database Inventory. */
import type { Client } from '@libsql/client';
import { AkuntansiError } from './akuntansi/posting';
import { beliBatch } from './inventory';
import { ALAT_DDL } from './inventory-admin';
import { invalidateInventoryCache } from './dashboard/inventory';
import { parseDateISO } from './core/validate';

export type BarisNota =
  | { materialId: number; jumlah: number; total: number }
  | { alat: { id?: number; nama: string; umurBulan: number }; jumlah: 1; total: number };

export interface Nota {
  id: string; tanggal: string; total: number; lampiranId: string; oleh: string;
  baris: { urut: number; materialId: number | null; alatId: number | null; nama: string; jumlah: number; total: number; batchId: number | null }[];
}

export async function siapkanSkemaNota(inv: Client): Promise<void> {
  await inv.executeMultiple(`
    ${ALAT_DDL};
    CREATE TABLE IF NOT EXISTS nota_pembelian (id TEXT PRIMARY KEY, tanggal TEXT NOT NULL, total INTEGER NOT NULL, lampiran_id TEXT NOT NULL,
      oleh TEXT NOT NULL, created_at INTEGER DEFAULT (unixepoch()));
    CREATE TABLE IF NOT EXISTS nota_baris (nota_id TEXT NOT NULL, material_id INTEGER, alat_id INTEGER, jumlah REAL NOT NULL, total INTEGER NOT NULL, batch_id INTEGER);
  `);
  for (const kolom of ['harga_beli INTEGER', 'tanggal_beli TEXT', 'umur_bulan INTEGER', 'aset_tetap_id INTEGER']) {
    await inv.execute(`ALTER TABLE alat_inventaris ADD COLUMN ${kolom}`).catch(() => { /* kolom sudah ada */ });
  }
}

const tolak = (pesan: string): never => { throw new AkuntansiError('INVALID', pesan); };
const positif = (n: number) => Number.isSafeInteger(n) && n > 0;

export async function simpanNota(
  inv: Client,
  n: { id: string; tanggal: string; totalNota: number; lampiranId: string; oleh: string; baris: BarisNota[] }
): Promise<{ sudahAda: boolean }> {
  if (!n.id) tolak('ID nota kosong.');
  if (!parseDateISO(n.tanggal)) tolak('Tanggal tidak valid.');
  if (!n.lampiranId) tolak('Lampiran nota wajib.');
  if (!n.baris.length) tolak('Nota belum punya baris.');
  for (const b of n.baris) {
    if (!positif(b.total) || !(b.jumlah > 0)) tolak('Jumlah dan harga tiap baris harus lebih dari 0.');
    if ('alat' in b && (b.jumlah !== 1 || !positif(b.alat.umurBulan) || !b.alat.nama.trim())) tolak('Alat perlu nama dan umur pakai (bulan); satu baris per unit.');
  }
  if (n.baris.reduce((s, b) => s + b.total, 0) !== n.totalNota) tolak('Total nota tidak sama dengan jumlah baris.');

  await siapkanSkemaNota(inv);
  const tx = await inv.transaction('write');
  try {
    const lama = (await tx.execute({
      sql: 'SELECT n.tanggal, b.material_id, b.jumlah, b.total FROM nota_pembelian n JOIN nota_baris b ON b.nota_id = n.id WHERE n.id = ?', args: [n.id]
    })).rows;
    if (lama.length) {
      const sidik = (x: string[]) => x.sort().join('|');
      const sama = lama[0].tanggal === n.tanggal
        && sidik(lama.map((r) => `${r.material_id ?? 'alat'}:${r.jumlah}:${r.total}`)) === sidik(n.baris.map((b) => `${'materialId' in b ? b.materialId : 'alat'}:${b.jumlah}:${b.total}`));
      if (!sama) tolak('Nota ini sudah tersimpan dengan isi lain. Muat ulang halaman lalu periksa di menu Keuangan.');
      return { sudahAda: true };
    }
    await tx.execute({
      sql: 'INSERT INTO nota_pembelian (id, tanggal, total, lampiran_id, oleh) VALUES (?, ?, ?, ?, ?)',
      args: [n.id, n.tanggal, n.totalNota, n.lampiranId, n.oleh]
    });
    for (const b of n.baris) {
      let alatId: number | null = null;
      let batchId: number | null = null;
      if ('materialId' in b) {
        const r = await beliBatch(tx, { materialId: b.materialId, quantity: b.jumlah, totalPrice: b.total, purchaseDate: n.tanggal, notes: `${n.oleh} — nota ${n.id.slice(0, 8)}` });
        batchId = r.batchId;
      } else if (b.alat.id) {
        const r = await tx.execute({
          sql: 'UPDATE alat_inventaris SET harga_beli = ?, tanggal_beli = ?, umur_bulan = ? WHERE id = ? AND harga_beli IS NULL AND aset_tetap_id IS NULL',
          args: [b.total, n.tanggal, b.alat.umurBulan, b.alat.id]
        });
        if (!r.rowsAffected) tolak('Alat tidak ditemukan atau sudah punya harga.');
        alatId = b.alat.id;
      } else {
        const r = await tx.execute({
          sql: "INSERT INTO alat_inventaris (nama, kondisi, jumlah, harga_beli, tanggal_beli, umur_bulan) VALUES (?, 'Baru', 1, ?, ?, ?) RETURNING id",
          args: [b.alat.nama.trim(), b.total, n.tanggal, b.alat.umurBulan]
        });
        alatId = Number(r.rows[0].id);
      }
      await tx.execute({
        sql: 'INSERT INTO nota_baris (nota_id, material_id, alat_id, jumlah, total, batch_id) VALUES (?, ?, ?, ?, ?, ?)',
        args: [n.id, 'materialId' in b ? b.materialId : null, alatId, b.jumlah, b.total, batchId]
      });
    }
    await tx.commit();
    invalidateInventoryCache();
    return { sudahAda: false };
  } finally {
    // close() sebelum commit membatalkan transaksi.
    tx.close();
  }
}

export async function daftarNota(inv: Client, f: { id?: string } = {}): Promise<Nota[]> {
  await siapkanSkemaNota(inv);
  const syarat = f.id ? 'WHERE n.id = ?' : '';
  const r = await inv.execute({
    sql: `SELECT n.id, n.tanggal, n.total AS total_nota, n.lampiran_id, n.oleh, b.rowid AS urut, b.material_id, b.alat_id, b.jumlah, b.total, b.batch_id,
                 COALESCE(m.name, a.nama) AS nama
          FROM nota_pembelian n JOIN nota_baris b ON b.nota_id = n.id
          LEFT JOIN materials m ON m.id = b.material_id LEFT JOIN alat_inventaris a ON a.id = b.alat_id
          ${syarat} ORDER BY n.tanggal, n.created_at, n.id, b.rowid`,
    args: f.id ? [f.id] : []
  });
  const hasil = new Map<string, Nota>();
  for (const x of r.rows) {
    const id = String(x.id);
    const n = hasil.get(id) ?? { id, tanggal: String(x.tanggal), total: Number(x.total_nota), lampiranId: String(x.lampiran_id), oleh: String(x.oleh), baris: [] };
    n.baris.push({
      urut: Number(x.urut), materialId: x.material_id == null ? null : Number(x.material_id), alatId: x.alat_id == null ? null : Number(x.alat_id),
      nama: String(x.nama ?? '?'), jumlah: Number(x.jumlah), total: Number(x.total), batchId: x.batch_id == null ? null : Number(x.batch_id)
    });
    hasil.set(id, n);
  }
  return [...hasil.values()];
}
