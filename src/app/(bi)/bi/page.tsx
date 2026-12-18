import { biDb } from '@/lib/bi/db';
import { ambilLokasi, bacaPilihan } from '@/lib/bi/lokasi';
import { ambilBulanan } from '@/lib/bi/ringkasan';
import { statusBasi, terakhirDiperbarui, terakhirBerhasil, langkahBermasalah, BATAS_BASI_HARI } from '@/lib/bi/status';
import { nowWib } from '@/lib/core/validate';
import { fmtNum } from '@/lib/dashboard/format';
import BiShell from '@/components/bi/BiShell';
import TombolSegarkan from '@/components/bi/TombolSegarkan';

export const dynamic = 'force-dynamic';

const rp = (n: number | null) => (n === null ? '–' : `Rp ${fmtNum(Math.round(n))}`);
const pct = (n: number | null) => (n === null ? '–' : `${(Math.round(n * 10) / 10).toLocaleString('id-ID')}%`);

function Kartu({ label, nilai }: { label: string; nilai: string }) {
  return (
    <article className="stat-card">
      <span className="stat-card__head"><span className="stat-card__label">{label}</span></span>
      <span className="stat-card__value">{nilai}</span>
    </article>
  );
}

export default async function BiRingkasan({ searchParams }: { searchParams: Promise<{ lokasi?: string }> }) {
  const bi = biDb();
  const daftar = await ambilLokasi(bi);
  const pilihan = bacaPilihan((await searchParams).lokasi, daftar);
  const aktif = pilihan.mode === 'satu' ? pilihan.lokasi.locationId : '';
  const rows = await ambilBulanan(bi, pilihan, daftar);
  const terakhir = await terakhirDiperbarui(bi);
  const berhasil = await terakhirBerhasil(bi);
  const masalah = await langkahBermasalah(bi);
  const basi = statusBasi(terakhir, nowWib().slice(0, 10));
  const rencana = pilihan.mode === 'satu' && pilihan.lokasi.status === 'rencana';
  const [terbaru] = rows;

  return (
    <BiShell daftar={daftar} aktif={aktif}>
      <section style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16, marginBottom: 24 }}>
        <TombolSegarkan />
        <span>
          {terakhir ? `Terakhir diperbarui ${terakhir.slice(0, 16)} UTC` : berhasil ? `Pembaruan terakhir tidak lengkap; data yang berhasil dimuat terakhir ${berhasil.slice(0, 16)} UTC` : 'Data belum pernah diperbarui'}
          {basi.basi && (
            <b role="status" style={{ marginLeft: 8, color: 'var(--warn, #b9770e)' }}>
              {basi.hari === null ? 'Tekan “Segarkan data” untuk memulai.' : `Data sudah ${basi.hari} hari (batas ${BATAS_BASI_HARI} hari).`}
            </b>
          )}
        </span>
      </section>
      {masalah.length > 0 && (
        <p role="alert" style={{ color: 'var(--danger, #c0392b)' }}>
          {masalah.map((m) => `Langkah ${m.langkah} berhenti: ${m.pesan}`).join(' · ')}
        </p>
      )}

      {rencana ? (
        <p>{pilihan.mode === 'satu' && `${pilihan.lokasi.nama} berstatus rencana: belum ada data operasional.`}</p>
      ) : !terbaru ? (
        <p>Belum ada data bulanan. Tekan “Segarkan data”.</p>
      ) : (
        <>
          <h2 style={{ fontSize: 16 }}>Bulan {terbaru.bulan}</h2>
          <div className="stat-grid" style={{ marginBottom: 24 }}>
            <Kartu label="Okupansi" nilai={pct(terbaru.okupansiPct)} />
            <Kartu label="RevPAR" nilai={rp(terbaru.revpar)} />
            <Kartu label="Pendapatan" nilai={rp(terbaru.pendapatan)} />
            <Kartu label="NOI" nilai={rp(terbaru.noi)} />
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>{['Bulan', 'Okupansi', 'RevPAR', 'Pendapatan', 'Beban', 'NOI', 'Collection'].map((h) => <th key={h} style={{ textAlign: 'left', padding: '6px 10px' }}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.bulan}>
                    <td style={{ padding: '6px 10px' }}>{r.bulan}</td>
                    <td style={{ padding: '6px 10px' }}>{pct(r.okupansiPct)}</td>
                    <td style={{ padding: '6px 10px' }}>{rp(r.revpar)}</td>
                    <td style={{ padding: '6px 10px' }}>{rp(r.pendapatan)}</td>
                    <td style={{ padding: '6px 10px' }}>{rp(r.bebanOpex)}</td>
                    <td style={{ padding: '6px 10px' }}>{rp(r.noi)}</td>
                    <td style={{ padding: '6px 10px' }}>{pct(r.collectionRate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </BiShell>
  );
}
