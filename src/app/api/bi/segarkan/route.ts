import { NextRequest, NextResponse } from 'next/server';
import { requireBi } from '@/lib/bi/api-guard';
import { biDb } from '@/lib/bi/db';
import { EtlSibuk, jalankanLangkah, LANGKAH } from '@/lib/bi/etl/jalankan';
import { bukaSumber } from '@/lib/bi/sumber-db';
import { cobaMulai } from '@/lib/bi/status';
import { nowWib } from '@/lib/core/validate';
import { writeAudit } from '@/lib/core/audit';

/**
 * Segarkan data BI dari database operasional, satu langkah per permintaan supaya tiap panggilan
 * muat di batas waktu fungsi. POST {} → daftar langkah; POST {langkah} → jalankan satu langkah. Owner saja.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const galat = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function POST(req: NextRequest) {
  const g = await requireBi();
  if (!g.ok) return g.res;

  const teks = await req.text().catch(() => '');
  if (teks.length > 1024) return galat('Data terlalu besar.', 413);
  let body: { langkah?: unknown } = {};
  if (teks) {
    try {
      body = JSON.parse(teks);
    } catch {
      return galat('Data tidak valid.', 400);
    }
  }
  if (body.langkah === undefined) return NextResponse.json({ langkah: LANGKAH.map((l) => l.id) });
  const id = body.langkah;
  if (typeof id !== 'string' || !LANGKAH.some((l) => l.id === id)) return galat('Langkah tidak dikenal.', 400);

  let bi;
  try {
    bi = biDb();
  } catch {
    return galat('Database BI belum dikonfigurasi.', 500);
  }
  if (!(await cobaMulai(bi))) return galat('Pembaruan data sedang berjalan. Coba lagi beberapa menit lagi.', 409);

  const sumber = (await bi.execute('SELECT id, env_url, env_token FROM etl_source WHERE aktif = 1 ORDER BY id LIMIT 1')).rows[0];
  if (!sumber) return galat('Belum ada sumber data aktif.', 500);
  let src;
  try {
    src = bukaSumber({ env_url: String(sumber.env_url), env_token: String(sumber.env_token) });
  } catch (e) {
    console.error('[api/bi/segarkan]', e);
    return galat('Sumber data tidak dapat dibuka. Periksa konfigurasi sumber.', 500);
  }

  let hasil;
  try {
    hasil = await jalankanLangkah(id, { src, bi, sumberId: Number(sumber.id), hariIni: nowWib().slice(0, 10) });
  } catch (e) {
    if (e instanceof EtlSibuk) return galat('Pembaruan data sedang berjalan. Coba lagi beberapa menit lagi.', 409);
    console.error('[api/bi/segarkan]', e);
    return galat('Pembaruan data gagal dimulai.', 500);
  }
  if (hasil.berikut === null) {
    await writeAudit({
      requestId: crypto.randomUUID(), user: { username: g.user.username, role: g.user.role }, moduleId: 'bi-segarkan', action: 'UPDATE',
      target: 'BI → ETL', row: 0, newData: hasil, status: hasil.status === 'ok' ? 'sukses' : 'gagal', error: hasil.pesan
    });
  }
  return NextResponse.json(hasil);
}
