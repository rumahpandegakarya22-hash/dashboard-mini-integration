'use client';

/* Isian rencana cicilan 2 dan seterusnya; cicilan 1 = uang yang diterima sekarang. */
import { Fragment } from 'react';
import { GlassDateField } from '@/components/ui/GlassCalendar';
import { susunJadwal } from '@/lib/akuntansi/cicilan';
import { rupiah } from '@/lib/akuntansi/jenis';

/** Hanya yang diubah admin; sisanya diusulkan otomatis. */
export type Rencana = Record<string, string>;

const angka = (s: string) => Number(s.replace(/\D/g, '') || 0);

export function hitungRencana(isian: Rencana, sisa: number, pertama: number, tanggal: string) {
  const kali = Number(isian.kali || 2);
  const jadwal = susunJadwal(sisa, kali, tanggal, Array.from({ length: kali }, (_, i) => ({
    nominal: i === 0 ? pertama : isian[`n${i}`] === undefined ? undefined : angka(isian[`n${i}`]),
    jatuhTempo: isian[`t${i}`]
  })));
  const jumlah = jadwal.reduce((n, j) => n + j.nominal, 0);
  const sah = pertama > 0 && pertama < sisa && jumlah === sisa && jadwal.every((j, i) => j.nominal > 0 && (!i || j.jatuhTempo > jadwal[i - 1].jatuhTempo));
  return { jadwal, jumlah, sah };
}

export default function IsianJadwal({ idp, isian, onUbah, sisa, pertama, tanggal }: {
  idp: string; isian: Rencana; onUbah: (r: Rencana) => void; sisa: number; pertama: number; tanggal: string;
}) {
  const { jadwal, jumlah, sah } = hitungRencana(isian, sisa, pertama, tanggal);
  const ubah = (k: string, v: string) => onUbah({ ...isian, [k]: v });
  return (
    <>
      <div className="field">
        <label htmlFor={`${idp}-kali`}>Jumlah cicilan</label>
        {/* Ganti jumlah = susun ulang dari awal. */}
        <select id={`${idp}-kali`} value={String(jadwal.length)} onChange={(e) => onUbah({ kali: e.target.value })}>
          {Array.from({ length: 11 }, (_, i) => <option key={i} value={i + 2}>{i + 2} kali (termasuk yang sekarang)</option>)}
        </select>
      </div>
      {jadwal.slice(1).map((j, x) => {
        const i = x + 1;
        return (
          <Fragment key={i}>
            <div className="field">
              <label htmlFor={`${idp}-n${i}`}>Nominal cicilan {i + 1}</label>
              <input id={`${idp}-n${i}`} inputMode="numeric" autoComplete="off" value={isian[`n${i}`] ?? (j.nominal ? j.nominal.toLocaleString('id-ID') : '')}
                onChange={(e) => ubah(`n${i}`, angka(e.target.value) ? angka(e.target.value).toLocaleString('id-ID') : '')} />
            </div>
            <div className="field">
              <label htmlFor={`${idp}-t${i}`}>Jatuh tempo cicilan {i + 1}</label>
              <GlassDateField id={`${idp}-t${i}`} value={j.jatuhTempo} onChange={(v) => ubah(`t${i}`, v)} buttonClassName="ou-datefield" />
            </div>
          </Fragment>
        );
      })}
      {jumlah !== sisa && <div className="banner error"><span>Jumlah cicilan {rupiah(jumlah)}, harus {rupiah(sisa)}.</span></div>}
      {jumlah === sisa && !sah && <div className="banner error"><span>Tiap cicilan harus lebih dari Rp0 dan tanggalnya berurutan.</span></div>}
    </>
  );
}
