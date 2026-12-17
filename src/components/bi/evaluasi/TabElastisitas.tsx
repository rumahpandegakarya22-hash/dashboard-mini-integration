import { rp } from '@/lib/bi/kalkulator/format';
import type { elastisitasPerTipe, periksaKecukupan } from '@/lib/bi/evaluasi/elastisitas';
import { tafsirElastisitas } from '@/lib/bi/evaluasi/elastisitas';
import { angkaId } from '@/lib/bi/kalkulator/format';
import FormPeristiwa from './FormPeristiwa';
import { Catatan, KORELASI } from './Catatan';

export interface DataElastisitas {
  kecukupan: ReturnType<typeof periksaKecukupan>;
  hasil: ReturnType<typeof elastisitasPerTipe>;
  peristiwa: { id: number; tanggal: string; jenis: string; catatan: string }[];
  lokasi: string;
}

const teksE = (e: number | null) => (e === null ? 'tidak terdefinisi' : angkaId(e, 2));

export default function TabElastisitas({ d }: { d: DataElastisitas }) {
  const k = d.kecukupan;
  return (
    <div>
      {k.cukup ? (
        d.hasil.map((t) => (
          <section key={t.tipe} style={{ marginBottom: 16 }}>
            <h3 style={{ fontSize: 14 }}>{t.tipe}: median {teksE(t.median)} ({tafsirElastisitas(t.median)})</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={{ textAlign: 'left' }}>Dari → ke</th><th>Harga</th><th>Elastisitas</th></tr></thead>
              <tbody>
                {t.pasangan.map((p) => (
                  <tr key={p.ke.dari}><td>{p.dari.dari} → {p.ke.dari}</td><td style={{ textAlign: 'right' }}>{rp(p.dari.harga)} → {rp(p.ke.harga)}</td><td style={{ textAlign: 'right' }}>{p.e === null ? 'tidak dibandingkan' : `${teksE(p.e)} (${tafsirElastisitas(p.e)})`}</td></tr>
                ))}
              </tbody>
            </table>
          </section>
        ))
      ) : (
        <div>
          <p><strong>Belum cukup data untuk elastisitas.</strong> {k.perubahanTerkumpul} dari {k.perubahanDibutuhkan} perubahan harga yang layak dibandingkan sudah terkumpul.</p>
          {k.kurangProspek.length > 0 && <p className="muted">Prospek kurang dari 20 pada: {k.kurangProspek.join('; ')}.</p>}
          {k.terganggu.length > 0 && <p className="muted">Tidak dibandingkan karena ada peristiwa (renovasi, promosi, dll.) pada: {k.terganggu.join('; ')}.</p>}
          <p className="muted">Sementara itu, lihat kurva kemauan membayar di tab Harga vs Segmen (estimasi niat, bukan perilaku).</p>
        </div>
      )}
      {k.cukup && (k.kurangProspek.length > 0 || k.terganggu.length > 0) && (
        <p className="muted">
          {k.terganggu.length > 0 && <>Tidak dibandingkan karena ada peristiwa pada: {k.terganggu.join('; ')}. </>}
          {k.kurangProspek.length > 0 && <>Prospek kurang dari 20 pada: {k.kurangProspek.join('; ')}.</>}
        </p>
      )}
      <FormPeristiwa lokasi={d.lokasi} daftar={d.peristiwa} />
      <Catatan teks={KORELASI} />
    </div>
  );
}
