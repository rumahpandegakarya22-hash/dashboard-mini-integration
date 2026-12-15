/* Dipanggil setelah menulis ke database Inventory. Gagal tidak menggagalkan penulisan: jurnal aman diulang (id turunan). */
import { turso } from '../core/turso';
import { getInventoryClient, isInventoryConfigured } from '../dashboard/inventory';
import { bukuBaru } from '../laporan/sumber';
import { sinkronInventory } from './inventory';

export async function sinkronBilaAktif(oleh: string): Promise<void> {
  if (!bukuBaru() || !isInventoryConfigured()) return;
  try {
    await sinkronInventory(turso(), getInventoryClient(), oleh);
  } catch (e) {
    console.error('[keuangan] sinkron inventory:', (e as Error)?.message);
  }
}
