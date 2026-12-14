/* Jenis transaksi → baris jurnal. Tanpa database, dipakai juga oleh form di browser. */
import { z } from 'zod';

const kode = z.number().int().positive();
const uang = z.number().int().positive();

export const skemaTransaksi = z
  .discriminatedUnion('jenis', [
    z.object({ jenis: z.literal('beban'), akun: kode, sumber: z.union([kode, z.literal('belum_dibayar'), z.literal('pribadi')]), nominal: uang }),
    z.object({ jenis: z.literal('bayar_utang'), akun: kode, kas: kode, nominal: uang }),
    z.object({ jenis: z.literal('cicilan_pinjaman'), kas: kode, pokok: uang, bunga: z.number().int().nonnegative() }),
    z.object({ jenis: z.literal('prive'), kas: kode, nominal: uang }),
    z.object({ jenis: z.literal('modal'), akun: z.union([z.literal(3001), z.literal(3002)]), kas: kode, nominal: uang }),
    z.object({ jenis: z.literal('pinjaman'), kas: kode, nominal: uang }),
    z.object({ jenis: z.literal('pendapatan_lain'), akun: kode, kas: kode, nominal: uang }),
    z.object({ jenis: z.literal('pindah_kas'), dari: kode, ke: kode, nominal: uang }),
    z.object({ jenis: z.literal('saldo_awal'), kas: kode, nominal: uang }),
    z.object({
      jenis: z.literal('beli_aset'), nama: z.string().trim().min(1).max(100), kategori: z.enum(['Bangunan', 'Peralatan Operasional', 'Furniture', 'Elektronik']),
      kas: kode, nominal: uang, umurBulan: z.number().int().min(1).max(600)
    }),
    z.object({ jenis: z.literal('beban_dimuka'), akun: kode, kas: kode, nominal: uang, jumlahBulan: z.number().int().min(2).max(240) })
  ])
  .refine((i) => i.jenis !== 'pindah_kas' || i.dari !== i.ke, { message: 'Akun asal dan tujuan sama.' });

/** Jenis yang punya efek samping (tagihan, titipan); batalnya hanya lewat modulnya. */
export const JENIS_MODUL: ReadonlySet<string> = new Set(['tagihan_terbit', 'akui_pendapatan', 'terima_tagihan', 'dp', 'potong_dp', 'deposit_terima', 'deposit_potong', 'deposit_kembali', 'pembelian', 'lengkapi_beli', 'pemakaian', 'nilai_awal', 'susut', 'amortisasi']);

/** Akun aset tetap per kategori aset_tetap. */
const AKUN_ASET = { Bangunan: 1502, 'Peralatan Operasional': 1503, Furniture: 1504, Elektronik: 1505 } as const;

export type InputTransaksi = z.infer<typeof skemaTransaksi>;
export type Baris = { akun: number; debit: number; kredit: number };

const dr = (akun: number, n: number): Baris => ({ akun, debit: n, kredit: 0 });
const cr = (akun: number, n: number): Baris => ({ akun, debit: 0, kredit: n });

export function susunBaris(i: InputTransaksi): Baris[] {
  switch (i.jenis) {
    case 'beban': {
      const sumber = i.sumber === 'belum_dibayar' ? 2001 : i.sumber === 'pribadi' ? 3002 : i.sumber;
      return [dr(i.akun, i.nominal), cr(sumber, i.nominal)];
    }
    case 'bayar_utang': return [dr(i.akun, i.nominal), cr(i.kas, i.nominal)];
    case 'cicilan_pinjaman':
      return [dr(2501, i.pokok), ...(i.bunga ? [dr(5010, i.bunga)] : []), cr(i.kas, i.pokok + i.bunga)];
    case 'prive': return [dr(3003, i.nominal), cr(i.kas, i.nominal)];
    case 'modal': return [dr(i.kas, i.nominal), cr(i.akun, i.nominal)];
    case 'pinjaman': return [dr(i.kas, i.nominal), cr(2501, i.nominal)];
    case 'pendapatan_lain': return [dr(i.kas, i.nominal), cr(i.akun, i.nominal)];
    case 'pindah_kas': return [dr(i.ke, i.nominal), cr(i.dari, i.nominal)];
    case 'saldo_awal': return [dr(i.kas, i.nominal), cr(3001, i.nominal)];
    case 'beban_dimuka': return [dr(1005, i.nominal), cr(i.kas, i.nominal)];
    case 'beli_aset': return [dr(AKUN_ASET[i.kategori], i.nominal), cr(i.kas, i.nominal)];
  }
}

export const rupiah = (n: number): string => `Rp${n.toLocaleString('id-ID')}`;

export function ringkasan(i: InputTransaksi, nama: (kode: number) => string): string {
  return susunBaris(i)
    .map((b) => {
      const n = rupiah(b.debit || b.kredit);
      const kelompok = String(b.akun)[0];
      if (kelompok === '5' || b.akun === 3003) return `${nama(b.akun)} ${n}.`;
      // Aset bertambah di debit; utang, modal, dan pendapatan bertambah di kredit.
      const bertambah = (kelompok === '1') === b.debit > 0;
      return `${nama(b.akun)} ${bertambah ? 'bertambah' : 'berkurang'} ${n}.`;
    })
    .join(' ');
}

/** Kebalikan susunBaris, untuk "batalkan dan isi ulang". Null bila jenisnya tidak bisa diisi ulang. */
export function inputDariBaris(jenis: string, baris: Baris[]): InputTransaksi | null {
  const debit = baris.find((b) => b.debit > 0);
  const kredit = baris.find((b) => b.kredit > 0);
  if (!debit || !kredit) return null;
  const pokok = baris.find((b) => b.akun === 2501 && b.debit > 0)?.debit ?? 0;
  const nominal = debit.debit;
  const sumber = kredit.akun === 2001 ? 'belum_dibayar' : kredit.akun === 3002 ? 'pribadi' : kredit.akun;
  const masuk = { kas: debit.akun, nominal };
  const keluar = { kas: kredit.akun, nominal };
  const calon: Record<string, object> = {
    beban: { akun: debit.akun, sumber, nominal },
    bayar_utang: { akun: debit.akun, ...keluar },
    cicilan_pinjaman: { kas: kredit.akun, pokok, bunga: baris.find((b) => b.akun === 5010)?.debit ?? 0 },
    prive: keluar,
    modal: { akun: kredit.akun, ...masuk },
    pinjaman: masuk,
    pendapatan_lain: { akun: kredit.akun, ...masuk },
    pindah_kas: { dari: kredit.akun, ke: debit.akun, nominal },
    saldo_awal: masuk
  };
  const r = skemaTransaksi.safeParse({ jenis, ...calon[jenis] });
  return r.success && calon[jenis] ? r.data : null;
}
