import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { writeAudit } from '@/lib/core/audit';
import { bacaAturan, GalatAturan, hapusTingkat, simpanAturan, simpanParameter, simpanTingkat } from '@/lib/poin/db';
import { AturanSkema, ParameterSkema, TingkatSkema } from '@/lib/poin/skema';

/** Aturan poin pelanggaran. Owner mengubah, Admin hanya membaca. */

async function gate(ubah: boolean) {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: 'Belum login.' }, { status: 401 }) };
  const boleh = user.role === 'owner' || (!ubah && user.role === 'admin_finance');
  if (!boleh) {
    return { error: NextResponse.json({ error: ubah ? 'Hanya Owner yang bisa mengubah aturan poin.' : 'Hanya Owner dan Admin yang bisa melihat aturan poin.' }, { status: 403 }) };
  }
  return { user };
}

const tolak = (pesan: string, status = 400) => NextResponse.json({ error: pesan }, { status });

function gagal(e: unknown) {
  if (e instanceof GalatAturan) return tolak(e.message, 409);
  console.error('[api/ops/admin/aturan-poin]', e);
  return tolak('Terjadi kesalahan pada server.', 500);
}

async function kirim(user: { username: string; role: string }, target: string, lama: unknown, baru: unknown) {
  await writeAudit({ requestId: `aturan-poin-${Date.now()}`, user, moduleId: 'aturan-poin', action: 'UPDATE', target, oldData: lama, newData: baru, status: 'sukses' });
  return NextResponse.json({ ok: true, data: await bacaAturan() });
}

export async function GET() {
  const g = await gate(false);
  if (g.error) return g.error;
  try {
    return NextResponse.json({ ok: true, data: await bacaAturan() });
  } catch (e) {
    return gagal(e);
  }
}

export async function PUT(req: NextRequest) {
  const g = await gate(true);
  if (g.error) return g.error;
  const b = (await req.json().catch(() => null)) as { jenis?: unknown; data?: unknown; baru?: unknown } | null;
  const skema = b?.jenis === 'aturan' ? AturanSkema : b?.jenis === 'tingkat' ? TingkatSkema : b?.jenis === 'parameter' ? ParameterSkema : null;
  if (!b || !skema) return tolak('Jenis perubahan tidak dikenal.');
  const cek = skema.safeParse(b.data);
  if (!cek.success) return tolak(cek.error.issues[0]?.message ?? 'Isian tidak valid.');

  try {
    const sebelum = await bacaAturan();
    if (b.jenis === 'aturan') {
      const a = AturanSkema.parse(cek.data);
      await simpanAturan(a, undefined, b.baru === true);
      return await kirim(g.user!, 'Turso → aturan_pelanggaran', sebelum.aturan.find((x) => x.kode === a.kode), a);
    }
    if (b.jenis === 'tingkat') {
      const t = TingkatSkema.parse(cek.data);
      await simpanTingkat(t, undefined, b.baru === true);
      return await kirim(g.user!, 'Turso → tangga_sanksi', sebelum.tangga.find((x) => x.ambang === t.ambang), t);
    }
    const p = ParameterSkema.parse(cek.data);
    await simpanParameter(p, g.user!.username);
    return await kirim(g.user!, 'Turso → app_config (poin_*)', sebelum.parameter, p);
  } catch (e) {
    return gagal(e);
  }
}

export async function DELETE(req: NextRequest) {
  const g = await gate(true);
  if (g.error) return g.error;
  const b = (await req.json().catch(() => null)) as { ambang?: unknown } | null;
  const ambang = Number(b?.ambang);
  if (!Number.isInteger(ambang) || ambang < 1) return tolak('Ambang tidak valid.');
  try {
    const lama = (await bacaAturan()).tangga.find((x) => x.ambang === ambang);
    await hapusTingkat(ambang);
    return await kirim(g.user!, 'Turso → tangga_sanksi (hapus)', lama, null);
  } catch (e) {
    return gagal(e);
  }
}
