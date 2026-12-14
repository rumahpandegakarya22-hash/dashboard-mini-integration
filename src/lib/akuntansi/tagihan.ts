/* Tagihan penghuni: terbit, pelunasan, pembatalan. */
import type { Client, Transaction } from '@libsql/client';
import { irisPerBulan, tambahBulan } from '../jurnal';
import { AkuntansiError, tulisTransaksi } from './posting';

export interface TagihanBaru {
  nomor: string; idPenghuni: string; noKamar: string;
  jenis: 'sewa' | 'denda' | 'selisih_kamar' | 'tambahan';
  /** Wajib untuk sewa. */
  periodeAwal?: string; jumlahBulan?: number;
  sewa: number; listrik?: number; denda?: number; diskon?: number; pajak?: number;
  invoiceSewaId?: number; tanggal: string; oleh: string;
}

export interface SaldoTagihan {
  id: number; nomor: string; idPenghuni: string; jenis: string; periodeAkhir: string | null;
  total: number; dibayar: number; sisa: number; voidPada: string | null;
}

const kurangiHari = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

async function terkunci(tx: Transaction, tanggal: string) {
  return (await tx.execute({ sql: 'SELECT 1 FROM akt_periode_tutup WHERE periode = ?', args: [tanggal.slice(0, 7)] })).rows.length > 0;
}

export async function terbitTagihan(tx: Transaction, t: TagihanBaru): Promise<number> {
  const { sewa, listrik = 0, denda = 0, diskon = 0, pajak = 0 } = t;
  const bruto = sewa + listrik + denda;
  const bulan = t.jenis === 'sewa' ? t.jumlahBulan ?? 0 : 0;
  if (t.jenis === 'sewa' && (bulan < 1 || !t.periodeAwal)) throw new AkuntansiError('INVALID', 'Periode sewa wajib.');
  if (bruto <= 0 || diskon < 0 || diskon > bruto || pajak < 0) throw new AkuntansiError('INVALID', 'Nominal tagihan tidak valid.');

  const id = `TAG-${t.nomor}`;
  const periode = bulan > 0;
  const kepala = { oleh: t.oleh, idPenghuni: t.idPenghuni };
  const baru = await tulisTransaksi(tx, {
    ...kepala, id, tanggal: t.tanggal, jenis: 'tagihan_terbit', keterangan: `Tagihan ${t.nomor} kamar ${t.noKamar}`,
    baris: [
      { akun: 1003, debit: bruto - diskon + pajak, kredit: 0 },
      { akun: 4901, debit: diskon, kredit: 0 },
      { akun: periode ? 2004 : 4001, debit: 0, kredit: periode ? sewa + listrik : sewa },
      { akun: 4006, debit: 0, kredit: periode ? 0 : listrik },
      { akun: 4005, debit: 0, kredit: denda },
      { akun: 2006, debit: 0, kredit: pajak }
    ]
  });
  if (!baru) throw new AkuntansiError('INVALID', `Nomor tagihan ${t.nomor} sudah dipakai.`);

  let n = 0;
  for (let i = 0; i < bulan; i++) {
    const awal = tambahBulan(t.periodeAwal!, i);
    const akhir = kurangiHari(tambahBulan(t.periodeAwal!, i + 1));
    for (const [akun, total, nama] of [[4001, sewa, 'Sewa'], [4006, listrik, 'Listrik']] as const) {
      const rata = Math.floor(total / bulan);
      const porsi = i === bulan - 1 ? total - rata * (bulan - 1) : rata;
      if (porsi <= 0) continue;
      for (const s of irisPerBulan(awal, akhir, porsi)) {
        await tulisTransaksi(tx, {
          ...kepala, id: `${id}-A${++n}`, tanggal: (await terkunci(tx, s.mulai)) ? t.tanggal : s.mulai, jenis: 'akui_pendapatan',
          keterangan: `Pengakuan sewa bln-${i + 1} ${nama} ${t.nomor} (${t.noKamar})`,
          baris: [{ akun: 2004, debit: s.nominal, kredit: 0 }, { akun, debit: 0, kredit: s.nominal }]
        });
      }
    }
  }

  const periodeAkhir = periode ? kurangiHari(tambahBulan(t.periodeAwal!, bulan)) : null;
  const r = await tx.execute({
    sql: `INSERT INTO akt_tagihan (nomor, id_penghuni, jenis, periode_awal, periode_akhir, bruto, diskon, pajak, transaksi_id, invoice_sewa_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    args: [t.nomor, t.idPenghuni, t.jenis, t.periodeAwal ?? null, periodeAkhir, bruto, diskon, pajak, id, t.invoiceSewaId ?? null]
  });
  return Number(r.rows[0].id);
}

export async function saldoTagihan(db: Client | Transaction, f: { idPenghuni?: string; terbuka?: boolean } = {}): Promise<SaldoTagihan[]> {
  const syarat = [f.idPenghuni ? 'id_penghuni = ?' : '', f.terbuka ? 'sisa > 0 AND void_pada IS NULL' : ''].filter(Boolean);
  const r = await db.execute({
    sql: `SELECT * FROM akt_tagihan_saldo ${syarat.length ? `WHERE ${syarat.join(' AND ')}` : ''} ORDER BY periode_akhir, tagihan_id`,
    args: f.idPenghuni ? [f.idPenghuni] : []
  });
  return r.rows.map((x) => ({
    id: Number(x.tagihan_id), nomor: String(x.nomor), idPenghuni: String(x.id_penghuni), jenis: String(x.jenis),
    periodeAkhir: x.periode_akhir == null ? null : String(x.periode_akhir),
    total: Number(x.total), dibayar: Number(x.dibayar), sisa: Number(x.sisa), voidPada: x.void_pada == null ? null : String(x.void_pada)
  }));
}
