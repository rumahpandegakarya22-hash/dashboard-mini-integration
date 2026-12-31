import { NextRequest, NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/core/auth';
import { turso } from '@/lib/core/turso';
import { nowWib } from '@/lib/core/validate';
import { writeAudit } from '@/lib/core/audit';
import { simpanDataLahir } from '@/lib/data-lahir';
import { cssFont, htmlKePdf } from '@/lib/invoice/pdf';
import { bacaIsian } from '@/lib/perjanjian/isian';
import { nomorPerjanjian } from '@/lib/perjanjian/nomor';
import { htmlPerjanjian } from '@/lib/perjanjian/template';
import { bolehBuatPdf } from '@/lib/core/redis';
import { pesanAman } from '@/lib/core/galat';

export const maxDuration = 60;

async function pengguna() {
  const user = await getSessionUser();
  return user && ['owner', 'admin'].includes(user.role) ? user : null;
}

const tolak = () => NextResponse.json({ error: 'Akses ditolak' }, { status: 403 });
const s = (v: unknown) => (v == null ? '' : String(v).trim());

/** Tanpa ?booking: daftar booking. Dengan ?booking: isian awal form. */
export async function GET(req: NextRequest) {
  if (!(await pengguna())) return tolak();
  const db = turso();
  const no = req.nextUrl.searchParams.get('booking');

  if (!no) {
    const res = await db.execute(
      // Yang menunggu check-in di atas, lalu penghuni yang sedang tinggal urut nomor kamar.
      `SELECT no_booking, nama_penyewa, kamar_no, tgl_masuk, status_booking FROM booking
       WHERE status_booking IN ('Pending', 'Konfirmasi', 'Check-in')
       ORDER BY status_booking = 'Check-in', CASE WHEN status_booking = 'Check-in' THEN kamar_no END, tgl_masuk`
    );
    return NextResponse.json({ data: res.rows });
  }

  const r = (
    await db.execute({
      sql: `SELECT b.nama_penyewa, b.no_hp, b.kamar_no, b.tgl_masuk, b.durasi_bulan, b.harga_disepakati,
                   b.tempat_lahir, b.tanggal_lahir, k.lantai, k.tipe_kamar,
                   p.pekerjaan, p.institusi, p.darurat1_nama, p.darurat1_nomor,
                   (SELECT d.grand_total FROM invoice_dp d
                     WHERE d.void_pada IS NULL AND CAST(d.no_kamar AS INTEGER) = b.kamar_no
                       AND (d.id_penghuni = b.id_penghuni OR (d.id_penghuni IS NULL AND lower(trim(d.nama)) = lower(trim(b.nama_penyewa))))
                     ORDER BY d.id DESC LIMIT 1) AS dp
            FROM booking b
            LEFT JOIN kamar k ON k.no_kamar = b.kamar_no
            LEFT JOIN tr_pendaftaran p ON p.no_booking = b.no_booking
            WHERE b.no_booking = ?`,
      args: [no]
    })
  ).rows[0];
  if (!r) return NextResponse.json({ error: 'Booking tidak ditemukan' }, { status: 404 });

  const tipe = (await db.execute('SELECT nama, harga_bulan FROM tipe_kamar ORDER BY nama')).rows
    .map((t) => ({ nama: s(t.nama), harga: s(t.harga_bulan) }));
  // Harga yang disepakati di booking didahulukan; bila kosong, pakai harga default tipenya.
  const hargaDefault = tipe.find((t) => t.nama === s(r.tipe_kamar))?.harga ?? '';

  return NextResponse.json({
    tipeKamar: tipe,
    isian: {
      tempatLahir: s(r.tempat_lahir), tanggalLahir: s(r.tanggal_lahir).slice(0, 10),
      nama: s(r.nama_penyewa), telp: s(r.no_hp), pekerjaan: s(r.pekerjaan), instansi: s(r.institusi),
      kamar: s(r.kamar_no), lantai: s(r.lantai), tipe: s(r.tipe_kamar),
      mulai: s(r.tgl_masuk).slice(0, 10), durasi: s(r.durasi_bulan),
      harga: Number(r.harga_disepakati) > 0 ? s(r.harga_disepakati) : hargaDefault, dp: s(r.dp),
      waliNama: s(r.darurat1_nama), waliTelp: s(r.darurat1_nomor)
    }
  });
}

/** Membuat PDF. NIK, alamat, dan data wali hanya dipakai di sini: jangan ditulis ke database atau log.
    Tempat dan tanggal lahir satu-satunya yang disimpan. */
export async function POST(req: Request) {
  const user = await pengguna();
  if (!user) return tolak();
  if (!(await bolehBuatPdf(user.id))) return NextResponse.json({ error: 'Terlalu banyak permintaan. Tunggu beberapa menit.' }, { status: 429 });
  const db = turso();
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const no = s(body.noBooking);

  const bk = (await db.execute({ sql: 'SELECT tempat_lahir, tanggal_lahir FROM booking WHERE no_booking = ?', args: [no] })).rows[0];
  if (!bk) return NextResponse.json({ error: 'Booking tidak ditemukan' }, { status: 404 });

  const lama = { tempat: s(bk.tempat_lahir), tanggal: s(bk.tanggal_lahir) };
  const lahir = { tempat: s(body.tempatLahir) || lama.tempat, tanggal: s(body.tanggalLahir) || lama.tanggal };
  let isian;
  try {
    isian = bacaIsian(body, lahir);
  } catch (e) {
    return NextResponse.json({ error: pesanAman(e, 'Isian tidak valid.') }, { status: 400 });
  }

  try {
    const lahirBerubah = lahir.tempat !== lama.tempat || lahir.tanggal !== lama.tanggal;
    if (lahirBerubah) await simpanDataLahir(db, no, lahir);
    const tanggal = nowWib().slice(0, 10);
    const nomor = await nomorPerjanjian(db, no, Number(tanggal.slice(0, 4)));
    const html = htmlPerjanjian({ ...isian, nomor, tanggal }, cssFont());
    const paraf = isian.wali ? '____&nbsp;&nbsp;____&nbsp;&nbsp;____' : '____&nbsp;&nbsp;____';
    const pdf = await htmlKePdf(html, {
      margin: '2.54cm',
      footer: `<div style="font:9px 'Times New Roman',serif;width:100%;text-align:right;padding:0 2.54cm">Paraf: ${paraf}&nbsp;&nbsp;&nbsp;&nbsp;Hal. <span class="pageNumber"></span></div>`
    });
    await writeAudit({ requestId: `perjanjian-${Date.now()}`, user, moduleId: 'perjanjian', action: 'CREATE', target: `PDF perjanjian ${nomor} (${no})`, newData: { nomor, lahirDiperbarui: lahirBerubah }, status: 'sukses' });
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${nomor.replaceAll('/', '-')}.pdf"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  } catch (e) {
    console.error('[perjanjian] gagal membuat PDF:', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Gagal membuat PDF. Coba lagi.' }, { status: 500 });
  }
}
