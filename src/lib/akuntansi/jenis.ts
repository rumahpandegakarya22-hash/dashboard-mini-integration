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
    z.object({ jenis: z.literal('saldo_awal'), kas: kode, nominal: uang })
  ])
  .refine((i) => i.jenis !== 'pindah_kas' || i.dari !== i.ke, { message: 'Akun asal dan tujuan sama.' });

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
