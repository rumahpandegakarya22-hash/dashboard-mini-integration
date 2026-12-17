import type { Client, InStatement } from '@libsql/client';
import type { KonteksEtl } from './jalankan';

/* Satuan `nominal` = total paket, sama dengan kolom kamar.harga_* (lib/master.ts membagi dengan
   jumlah bulan untuk mendapat tarif per bulan). Dua sumber rekonstruksi bersatuan per bulan,
   jadi dikali jumlah bulannya: invoice_sewa.harga_sewa (total_sewa = harga_sewa × bulan,
   lib/invoice/edit.ts) dan booking.harga_disepakati (dibanding harga_bulan, handlers/penghuni-baru.ts). */

const TIER_KOLOM: [string, string][] = [
  ['1', 'harga_bulan'], ['2', 'harga_2bulan'], ['3', 'harga_3bulan'], ['6', 'harga_6bulan'], ['9', 'harga_9bulan'], ['12', 'harga_tahun']
];
const TIER = new Set(TIER_KOLOM.map(([t]) => t));
const TGL = /^\d{4}-\d{2}-\d{2}$/;

export interface LogRow { no_kamar: number; tipe_kamar: string | null; tier: string; harga_lama: number | null; harga_baru: number | null; diubah_pada: string }
export interface PerubahanHarga { tipeKamar: string; tier: string; diubahPada: string; hargaLama: number | null; hargaBaru: number }

/** Update massal satu tipe (N kamar, satu waktu) dicatat trigger N baris; di sini jadi satu perubahan. */
export function ringkasLog(rows: LogRow[]): PerubahanHarga[] {
  const unik = new Map<string, PerubahanHarga>();
  for (const r of rows) {
    if (!r.tipe_kamar || r.harga_baru == null) continue;
    unik.set([r.tipe_kamar, r.tier, r.diubah_pada, r.harga_lama, r.harga_baru].join('|'), {
      tipeKamar: r.tipe_kamar, tier: r.tier, diubahPada: r.diubah_pada, hargaLama: r.harga_lama, hargaBaru: Number(r.harga_baru)
    });
  }
  return [...unik.values()];
}

const UPSERT = `INSERT INTO harga_kamar_riwayat (location_key, tipe_kamar, tier, nominal, valid_from, asal, keyakinan)
  VALUES (?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (location_key, tipe_kamar, tier, valid_from, asal) DO UPDATE SET nominal = excluded.nominal`;

type Titik = { tipe: string; tier: string; tgl: string; nominal: number };

/** Per (tipe, tier, bulan) ambil harga yang paling sering muncul (meredam diskon sesekali), lalu catat hanya saat berubah. */
function tandaiPerubahan(titik: Titik[]): Titik[] {
  const perBulan = new Map<string, Map<number, { n: number; tgl: string }>>();
  for (const t of titik) {
    const kunci = `${t.tipe}|${t.tier}|${t.tgl.slice(0, 7)}`;
    const m = perBulan.get(kunci) ?? new Map();
    const c = m.get(t.nominal) ?? { n: 0, tgl: t.tgl };
    m.set(t.nominal, { n: c.n + 1, tgl: t.tgl < c.tgl ? t.tgl : c.tgl });
    perBulan.set(kunci, m);
  }
  const bulanan = [...perBulan.entries()].map(([kunci, m]) => {
    const [tipe, tier, bulan] = kunci.split('|');
    const [nominal, c] = [...m.entries()].sort((a, b) => b[1].n - a[1].n || b[0] - a[0])[0];
    return { tipe, tier, bulan, tgl: c.tgl, nominal };
  }).sort((a, b) => a.bulan.localeCompare(b.bulan));
  const terakhir = new Map<string, number>();
  const hasil: Titik[] = [];
  for (const b of bulanan) {
    const s = `${b.tipe}|${b.tier}`;
    if (terakhir.get(s) === b.nominal) continue;
    terakhir.set(s, b.nominal);
    hasil.push({ tipe: b.tipe, tier: b.tier, tgl: b.tgl, nominal: b.nominal });
  }
  return hasil;
}

async function terapkan(bi: Client, stmts: InStatement[]): Promise<number> {
  let n = 0;
  for (let i = 0; i < stmts.length; i += 500) {
    n += (await bi.batch(stmts.slice(i, i + 500), 'write')).reduce((a, x) => a + x.rowsAffected, 0);
  }
  return n;
}

async function rekonstruksi(k: KonteksEtl): Promise<{ masuk: number; gagal: number }> {
  const ada = Number((await k.bi.execute({
    sql: "SELECT COUNT(*) n FROM harga_kamar_riwayat WHERE location_key = ? AND asal IN ('rekonstruksi_invoice', 'rekonstruksi_booking')", args: [k.locationKey]
  })).rows[0].n);
  if (ada > 0) return { masuk: 0, gagal: 0 };

  let gagal = 0;
  const ambil = (rows: Record<string, unknown>[], tipe: string, bulan: string, harga: string, tgl: string): Titik[] => {
    const out: Titik[] = [];
    for (const r of rows) {
      const tier = String(r[bulan] ?? '');
      if (!TIER.has(tier)) { gagal++; continue; }
      const t = String(r[tgl] ?? '');
      if (!TGL.test(t)) continue;
      out.push({ tipe: String(r[tipe]).trim(), tier, tgl: t, nominal: Math.round(Number(r[harga]) * Number(tier)) });
    }
    return out;
  };

  const inv = (await k.src.execute(`SELECT tipe_kamar, jumlah_bulan, harga_sewa, substr(periode_awal, 1, 10) tgl FROM invoice_sewa
    WHERE void_pada IS NULL AND tipe_kamar IS NOT NULL AND TRIM(tipe_kamar) != '' AND harga_sewa > 0`)).rows;
  const dariInvoice = tandaiPerubahan(ambil(inv, 'tipe_kamar', 'jumlah_bulan', 'harga_sewa', 'tgl'));

  // Booking hanya mengisi seri (tipe, tier) yang tidak punya data invoice, supaya dua sumber tidak saling berselang-seling.
  const adaInvoice = new Set(dariInvoice.map((t) => `${t.tipe}|${t.tier}`));
  const bk = (await k.src.execute(`SELECT kam.tipe_kamar, b.durasi_bulan, b.harga_disepakati, substr(b.tanggal_booking, 1, 10) tgl
    FROM booking b JOIN kamar kam ON CAST(kam.no_kamar AS TEXT) = CAST(b.kamar_no AS TEXT)
    WHERE b.harga_disepakati > 0 AND kam.tipe_kamar IS NOT NULL AND TRIM(kam.tipe_kamar) != ''`)).rows;
  const dariBooking = tandaiPerubahan(ambil(bk, 'tipe_kamar', 'durasi_bulan', 'harga_disepakati', 'tgl')).filter((t) => !adaInvoice.has(`${t.tipe}|${t.tier}`));

  const tulis = (list: Titik[], asal: string): InStatement[] =>
    list.map((t) => ({ sql: UPSERT, args: [k.locationKey, t.tipe, t.tier, t.nominal, t.tgl, asal, 'rendah'] }));
  return { masuk: await terapkan(k.bi, [...tulis(dariInvoice, 'rekonstruksi_invoice'), ...tulis(dariBooking, 'rekonstruksi_booking')]), gagal };
}

async function dariLog(k: KonteksEtl): Promise<number> {
  const rows = (await k.src.execute('SELECT no_kamar, tipe_kamar, tier, harga_lama, harga_baru, diubah_pada FROM kamar_harga_log ORDER BY id')).rows as unknown as LogRow[];
  // Beberapa perubahan di hari yang sama pada satu seri: yang terakhir yang berlaku.
  const perHari = new Map<string, PerubahanHarga>();
  for (const p of ringkasLog(rows).sort((a, b) => a.diubahPada.localeCompare(b.diubahPada))) {
    perHari.set(`${p.tipeKamar}|${p.tier}|${p.diubahPada.slice(0, 10)}`, p);
  }
  return terapkan(k.bi, [...perHari.values()].map((p) => ({
    sql: UPSERT, args: [k.locationKey, p.tipeKamar, p.tier, p.hargaBaru, p.diubahPada.slice(0, 10), 'log', 'tinggi']
  })));
}

async function snapshot(k: KonteksEtl): Promise<number> {
  const terakhir = new Map<string, number>();
  for (const r of (await k.bi.execute({
    sql: 'SELECT tipe_kamar, tier, nominal FROM harga_kamar_riwayat WHERE location_key = ? AND valid_from <= ? ORDER BY valid_from, id', args: [k.locationKey, k.hariIni]
  })).rows) terakhir.set(`${r.tipe_kamar}|${r.tier}`, Number(r.nominal));

  const kamar = (await k.src.execute(`SELECT tipe_kamar, ${TIER_KOLOM.map(([, c]) => c).join(', ')} FROM kamar
    WHERE tipe_kamar IS NOT NULL AND TRIM(tipe_kamar) != '' ORDER BY no_kamar`)).rows;
  const tarif = new Map<string, Record<string, unknown>>();
  for (const r of kamar) if (!tarif.has(String(r.tipe_kamar).trim())) tarif.set(String(r.tipe_kamar).trim(), r);

  const stmts: InStatement[] = [];
  for (const [tipe, r] of tarif) {
    for (const [tier, kolom] of TIER_KOLOM) {
      const nominal = Number(r[kolom] ?? 0);
      if (nominal > 0 && terakhir.get(`${tipe}|${tier}`) !== nominal) {
        stmts.push({ sql: UPSERT, args: [k.locationKey, tipe, tier, nominal, k.hariIni, 'snapshot', 'sedang'] });
      }
    }
  }
  return terapkan(k.bi, stmts);
}

// valid_to tiap baris = valid_from baris berikutnya pada seri (tipe, tier) yang sama; baris terakhir terbuka.
async function sambungInterval(k: KonteksEtl): Promise<void> {
  const rows = (await k.bi.execute({
    sql: 'SELECT id, tipe_kamar, tier, valid_from, valid_to FROM harga_kamar_riwayat WHERE location_key = ? ORDER BY tipe_kamar, tier, valid_from, id',
    args: [k.locationKey]
  })).rows;
  const stmts: InStatement[] = [];
  rows.forEach((r, i) => {
    const b = rows[i + 1];
    const sama = b && b.tipe_kamar === r.tipe_kamar && b.tier === r.tier;
    const seharusnya = sama ? b.valid_from : null;
    if ((r.valid_to ?? null) !== seharusnya) stmts.push({ sql: 'UPDATE harga_kamar_riwayat SET valid_to = ? WHERE id = ?', args: [seharusnya, Number(r.id)] });
  });
  await terapkan(k.bi, stmts);
}

export async function muatHarga(k: KonteksEtl): Promise<{ masuk: number; gagal: number }> {
  const rek = await rekonstruksi(k);
  const masuk = rek.masuk + (await dariLog(k)) + (await snapshot(k));
  await sambungInterval(k);
  return { masuk, gagal: rek.gagal };
}
