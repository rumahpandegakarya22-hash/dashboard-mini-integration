import { parseDateISO, parseRupiah, parseTanggalLahir, required } from '../core/validate';
import { listrikTermasukSewa, perluWali, type DataPerjanjian } from './template';

type Body = Record<string, unknown>;

function nik(v: unknown, label: string): string {
  const s = String(v ?? '').replace(/\s/g, '');
  if (!/^\d{16}$/.test(s)) throw new Error(`${label} harus 16 digit angka.`);
  return s;
}

function positif(n: number, label: string): number {
  if (!Number.isFinite(n) || n <= 0) throw new Error(`${label} wajib diisi.`);
  return n;
}

/** Validasi isian form. Data lahir datang dari booking (database), bukan dari form. */
export function bacaIsian(b: Body, lahir: { tempat: string; tanggal: string }): Omit<DataPerjanjian, 'nomor' | 'tanggal'> {
  if (!lahir.tanggal) throw new Error('Tanggal lahir belum ada. Lengkapi dulu di data booking.');
  const tanggalLahir = parseTanggalLahir(lahir.tanggal);
  const mulai = parseDateISO(String(b.mulai ?? ''));
  const teks = (k: string) => String(b[k] ?? '').trim();
  const data = {
    nama: required(b.nama, 'Nama'),
    nik: nik(b.nik, 'NIK penghuni'),
    tempatLahir: lahir.tempat,
    tanggalLahir,
    alamat: required(b.alamat, 'Alamat sesuai KTP'),
    telp: required(b.telp, 'No. telepon'),
    pekerjaan: required(b.pekerjaan, 'Pekerjaan'),
    instansi: required(b.instansi, 'Instansi/kampus'),
    kamar: required(b.kamar, 'Kamar'),
    lantai: teks('lantai'),
    tipe: required(b.tipe, 'Tipe kamar'),
    mulai,
    durasi: positif(Number(b.durasi), 'Durasi'),
    harga: positif(parseRupiah(teks('harga')), 'Harga per bulan'),
    dp: positif(parseRupiah(teks('dp')), 'DP'),
    listrikDitanggung: !listrikTermasukSewa(teks('tipe')),
    nikPengelola: nik(b.nikPengelola, 'NIK pengelola')
  };
  if (!perluWali(tanggalLahir, mulai)) return data;
  return {
    ...data,
    wali: {
      nama: required(b.waliNama, 'Nama wali'),
      nik: nik(b.waliNik, 'NIK wali'),
      alamat: required(b.waliAlamat, 'Alamat wali'),
      telp: required(b.waliTelp, 'No. telepon wali')
    }
  };
}
