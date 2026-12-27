import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { writeAudit } from '@/lib/core/audit';
import { turso } from '@/lib/core/turso';
import { nowWib } from '@/lib/core/validate';
import { claimRequestId, redis, nsKey } from '@/lib/core/redis';
import { GalatAturan } from '@/lib/poin/db';
import * as L from '@/lib/poin/layanan';
import { bayarDendaTunai, daftarAkunKas } from '@/lib/deposit';

/** Pencatatan dan tindak lanjut pelanggaran. Owner dan Admin; memutuskan keberatan, void, dan tinjauan hanya Owner. */

const KHUSUS_OWNER = new Set(['putuskan', 'void', 'tinjau']);
const konteks = (): L.Konteks => ({ db: turso(), kini: nowWib() });
const tolak = (pesan: string, status = 400) => NextResponse.json({ error: pesan }, { status });

async function gate() {
  const user = await getSessionUser();
  if (!user) return { error: tolak('Belum login.', 401) };
  if (user.role !== 'owner' && user.role !== 'admin') return { error: tolak('Hanya Owner dan Admin yang bisa mengelola pelanggaran.', 403) };
  return { user };
}

function gagal(e: unknown) {
  if (e instanceof GalatAturan) return tolak(e.message, 409);
  console.error('[api/ops/admin/pelanggaran]', e);
  return tolak('Terjadi kesalahan pada server.', 500);
}

export async function GET() {
  const g = await gate();
  if (g.error) return g.error;
  try {
    return NextResponse.json({ ok: true, data: await L.daftar(konteks()), akunKas: await daftarAkunKas() });
  } catch (e) {
    return gagal(e);
  }
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g.error) return g.error;
  const user = g.user!;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const aksi = String(b?.aksi ?? '');
  if (!b) return tolak('Body bukan JSON.');
  if (KHUSUS_OWNER.has(aksi) && user.role !== 'owner') return tolak('Hanya Owner yang bisa melakukan aksi ini.', 403);
  const id = Number(b.id);
  const ctx = konteks();

  // Mencegah klik ganda membuat dua catatan (dua kali poin).
  let kunciUlang: string | null = null;
  try {
    if (aksi === 'pratinjau') return NextResponse.json({ ok: true, pratinjau: await L.pratinjau(b.data, ctx) });

    if (aksi === 'catat') {
      const requestId = String(b.requestId ?? '');
      if (!requestId) return tolak('request_id wajib disertakan.');
      if (!(await claimRequestId(requestId))) return tolak('Permintaan ini sudah diproses sebelumnya.', 409);
      kunciUlang = nsKey(`req:${requestId}`);
    } else if (!Number.isInteger(id) || id < 1) {
      return tolak('Catatan tidak valid.');
    }

    let baris = id;
    if (aksi === 'catat') baris = await L.catat(b.data, user.username, ctx);
    else if (aksi === 'beritahu') await L.beritahu(id, ctx);
    else if (aksi === 'keberatan') await L.keberatan(id, String(b.alasan ?? ''), ctx);
    else if (aksi === 'putuskan') {
      if (b.hasil !== 'berlaku' && b.hasil !== 'dibatalkan') return tolak('Keputusan tidak dikenal.');
      await L.putuskan(id, b.hasil, user.username, ctx);
    } else if (aksi === 'void') await L.batalkanCatatan(id, String(b.alasan ?? ''), user.username, ctx);
    else if (aksi === 'selesai') await L.selesaikanSanksi(id, ctx);
    else if (aksi === 'bayar-denda') await bayarDendaTunai(id, Number(b.akunKas), ctx.kini.slice(0, 10));
    else if (aksi === 'tinjau') {
      if (b.jenis === 'sanksi') await L.tutupTinjauan({ jenis: 'sanksi', id, batalkan: b.batalkan === true }, ctx);
      else if (b.jenis === 'kurang' && (b.sanksiJenis === 'tangga' || b.sanksiJenis === 'langsung' || b.sanksiJenis === 'satuan')) {
        await L.tutupTinjauan({ jenis: 'kurang', id, sanksiJenis: b.sanksiJenis, ambang: Number(b.ambang), buat: b.buat === true }, ctx);
      } else return tolak('Tinjauan tidak valid.');
    } else return tolak('Aksi tidak dikenal.');
    // Perubahan sudah tersimpan: kegagalan sesudah ini tidak boleh membuka klaim, supaya tidak tercatat dua kali.
    kunciUlang = null;

    await writeAudit({
      requestId: `pelanggaran-${aksi}-${Date.now()}`, user, moduleId: 'pelanggaran-peraturan',
      action: aksi === 'catat' ? 'CREATE' : 'UPDATE', target: `Turso → pelanggaran (${aksi})`, row: baris, newData: b, status: 'sukses',
    });
    const data = await L.daftar(konteks()).catch((e) => {
      console.error('[api/ops/admin/pelanggaran] tersimpan, tetapi daftar gagal dimuat:', e);
      return null;
    });
    return NextResponse.json({ ok: true, data, id: baris });
  } catch (e) {
    if (kunciUlang) await redis.del(kunciUlang); // lepas klaim supaya bisa dicoba lagi setelah isian diperbaiki
    return gagal(e);
  }
}
