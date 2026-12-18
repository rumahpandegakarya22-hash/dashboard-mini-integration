import type { Client } from '@libsql/client';

export interface Lokasi { locationKey: number; locationId: string; nama: string; status: 'operasional' | 'rencana' }
export type PilihanLokasi = { mode: 'semua' } | { mode: 'satu'; lokasi: Lokasi };

export async function ambilLokasi(db: Client): Promise<Lokasi[]> {
  const r = await db.execute('SELECT location_key, location_id, nama, status FROM dim_location ORDER BY location_key');
  return r.rows.map((x) => ({ locationKey: Number(x.location_key), locationId: String(x.location_id), nama: String(x.nama), status: x.status as Lokasi['status'] }));
}

export function bacaPilihan(param: string | undefined, daftar: Lokasi[]): PilihanLokasi {
  const lokasi = daftar.find((l) => l.locationId === param);
  return lokasi ? { mode: 'satu', lokasi } : { mode: 'semua' };
}

export function kondisiLokasi(p: PilihanLokasi, kolom = 'location_key'): { sql: string; args: number[] } {
  return p.mode === 'semua' ? { sql: '1=1', args: [] } : { sql: `${kolom} = ?`, args: [p.lokasi.locationKey] };
}
