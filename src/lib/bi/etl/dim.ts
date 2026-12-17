import { createHash } from 'node:crypto';
import type { Client, InStatement } from '@libsql/client';
import type { KonteksEtl } from './jalankan';

export interface DimDateRow {
  date_key: number; date: string; day: number; week: number; month: number; quarter: number; year: number; is_weekend: number;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

// Nomor minggu ISO-8601: minggu milik tahun tempat hari Kamisnya jatuh.
function mingguIso(d: Date): number {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}

export function bangunDimDate(dari: string, sampai: string): DimDateRow[] {
  const out: DimDateRow[] = [];
  for (const d = new Date(`${dari}T00:00:00Z`); iso(d) <= sampai; d.setUTCDate(d.getUTCDate() + 1)) {
    const date = iso(d);
    const bulan = d.getUTCMonth() + 1;
    out.push({
      date_key: Number(date.replaceAll('-', '')), date, day: d.getUTCDate(), week: mingguIso(d), month: bulan,
      quarter: Math.ceil(bulan / 3), year: d.getUTCFullYear(), is_weekend: [0, 6].includes(d.getUTCDay()) ? 1 : 0
    });
  }
  return out;
}

export function pseudonim(idPenghuni: string, garam: string): string {
  if (!garam) throw new Error('Garam pseudonim (BI_SALT) kosong.');
  return createHash('sha256').update(`${garam}:${idPenghuni}`).digest('hex');
}

async function tulis(bi: Client, stmts: InStatement[]): Promise<number> {
  let n = 0;
  for (let i = 0; i < stmts.length; i += 500) {
    const r = await bi.batch(stmts.slice(i, i + 500), 'write');
    n += r.reduce((a, x) => a + x.rowsAffected, 0);
  }
  return n;
}

const TGL = "GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'";

async function muatTanggal(k: KonteksEtl): Promise<number> {
  const r = await k.src.execute(`SELECT MIN(d) d FROM (
    SELECT substr(MIN(tanggal_mulai), 1, 10) d FROM occupancy_history WHERE tanggal_mulai ${TGL}
    UNION ALL SELECT substr(MIN(tanggal_booking), 1, 10) FROM booking WHERE tanggal_booking ${TGL})`);
  const dari = r.rows[0].d ? String(r.rows[0].d) : `${k.hariIni.slice(0, 4)}-01-01`;
  const akhir = new Date(`${k.hariIni}T00:00:00Z`);
  akhir.setUTCDate(akhir.getUTCDate() + 365);
  return tulis(k.bi, bangunDimDate(dari, iso(akhir)).map((x) => ({
    sql: 'INSERT OR IGNORE INTO dim_date (date_key, date, day, week, month, quarter, year, is_weekend) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    args: [x.date_key, x.date, x.day, x.week, x.month, x.quarter, x.year, x.is_weekend]
  })));
}

// SCD tipe 2: perubahan atribut menutup baris aktif (valid_to) lalu membuka baris baru.
// Perubahan di hari yang sama dengan valid_from baris aktif memperbarui baris itu (kunci unik memuat valid_from).
async function muatKamar(k: KonteksEtl): Promise<number> {
  const kamar = (await k.src.execute('SELECT no_kamar, tipe_kamar, luas_m2, fasilitas FROM kamar')).rows;
  const buka = new Set((await k.src.execute('SELECT DISTINCT no_kamar FROM kamar_maintenance WHERE ditutup_pada IS NULL')).rows.map((r) => String(r.no_kamar)));
  const aktif = new Map((await k.bi.execute({
    sql: 'SELECT room_key, room_id, room_type, area_m2, facility_category, rentable_flag, valid_from FROM dim_room WHERE location_key = ? AND valid_to IS NULL',
    args: [k.locationKey]
  })).rows.map((r) => [String(r.room_id), r]));

  const stmts: InStatement[] = [];
  for (const r of kamar) {
    const id = String(r.no_kamar);
    const nilai = [r.tipe_kamar ?? null, r.luas_m2 ?? null, r.fasilitas ?? null, buka.has(id) ? 0 : 1];
    const a = aktif.get(id);
    const baru: InStatement = {
      sql: 'INSERT INTO dim_room (location_key, room_id, room_type, area_m2, facility_category, rentable_flag, valid_from) VALUES (?, ?, ?, ?, ?, ?, ?)',
      args: [k.locationKey, id, ...nilai, k.hariIni]
    };
    if (!a) { stmts.push(baru); continue; }
    const sama = [a.room_type ?? null, a.area_m2 ?? null, a.facility_category ?? null, Number(a.rentable_flag)].every((v, i) => v === nilai[i]);
    if (sama) continue;
    if (a.valid_from === k.hariIni) {
      stmts.push({ sql: 'UPDATE dim_room SET room_type = ?, area_m2 = ?, facility_category = ?, rentable_flag = ? WHERE room_key = ?', args: [...nilai, Number(a.room_key)] });
    } else {
      stmts.push({ sql: 'UPDATE dim_room SET valid_to = ? WHERE room_key = ?', args: [k.hariIni, Number(a.room_key)] }, baru);
    }
  }
  return tulis(k.bi, stmts);
}

async function muatPenyewa(k: KonteksEtl, garam: string): Promise<number> {
  const id = (await k.src.execute(`SELECT id_penghuni FROM occupancy_history WHERE id_penghuni IS NOT NULL
    UNION SELECT id_penghuni FROM booking WHERE id_penghuni IS NOT NULL`)).rows.map((r) => String(r.id_penghuni));
  const sumber = new Map((await k.src.execute(`SELECT id_penghuni, sumber_leads FROM booking
    WHERE id_penghuni IS NOT NULL AND sumber_leads IS NOT NULL ORDER BY tanggal_booking`)).rows.map((r) => [String(r.id_penghuni), String(r.sumber_leads)]));
  return tulis(k.bi, id.map((p) => ({
    sql: `INSERT INTO dim_tenant (tenant_hash, acquisition_source) VALUES (?, ?)
          ON CONFLICT(tenant_hash) DO UPDATE SET acquisition_source = COALESCE(excluded.acquisition_source, dim_tenant.acquisition_source)`,
    args: [pseudonim(p, garam), sumber.get(p) ?? null]
  })));
}

async function muatAkun(k: KonteksEtl): Promise<number> {
  const akun = (await k.src.execute('SELECT kode, nama, kelompok, arus_kas FROM akt_akun')).rows;
  return tulis(k.bi, akun.map((a) => ({
    sql: `INSERT INTO dim_account (account_code, account_name, account_group, financial_statement_category, capex_opex) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(account_code) DO UPDATE SET account_name = excluded.account_name, account_group = excluded.account_group,
            financial_statement_category = excluded.financial_statement_category, capex_opex = excluded.capex_opex`,
    args: [
      Number(a.kode), String(a.nama), String(a.kelompok),
      ['Pendapatan', 'Beban'].includes(String(a.kelompok)) ? 'Laba Rugi' : 'Neraca',
      a.kelompok === 'Aset' && a.arus_kas === 'Investasi' ? 'CAPEX' : a.kelompok === 'Beban' ? 'OPEX' : null
    ]
  })));
}

export async function muatDim(k: KonteksEtl): Promise<{ masuk: number; gagal: number }> {
  const garam = process.env.BI_SALT;
  if (!garam) throw new Error('BI_SALT belum di-set di environment (garam pseudonim penghuni).');
  const masuk = (await muatTanggal(k)) + (await muatKamar(k)) + (await muatPenyewa(k, garam)) + (await muatAkun(k));
  return { masuk, gagal: 0 };
}
