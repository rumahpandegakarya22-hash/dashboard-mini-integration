import { biDb } from '@/lib/bi/db';
import { ambilLokasi, bacaPilihan } from '@/lib/bi/lokasi';
import { nowWib } from '@/lib/core/validate';
import { cukupUntukYoY, dekomposisiPendapatan, yoy } from '@/lib/bi/evaluasi/pertumbuhan';
import { bandingSegmen, kurvaKemauanMembayar, posisiHarga } from '@/lib/bi/evaluasi/harga-segmen';
import { elastisitasPerTipe, periksaKecukupan } from '@/lib/bi/evaluasi/elastisitas';
import { daftarPeristiwa } from '@/lib/bi/evaluasi/peristiwa';
import { muatAgg, muatBudgetProspek, muatPendapatanSegmen, muatRentangHarga } from '@/lib/bi/evaluasi/muat';
import BiShell from '@/components/bi/BiShell';
import EvaluasiTabs from '@/components/bi/evaluasi/EvaluasiTabs';
import TabPertumbuhan from '@/components/bi/evaluasi/TabPertumbuhan';
import TabHargaSegmen from '@/components/bi/evaluasi/TabHargaSegmen';
import TabElastisitas from '@/components/bi/evaluasi/TabElastisitas';
import { redirect } from 'next/navigation';
import { getAuthState } from '@/lib/core/auth';
import { guardBi } from '@/lib/bi/akses';

export const dynamic = 'force-dynamic';

export default async function BiEvaluasi({ searchParams }: { searchParams: Promise<{ lokasi?: string }> }) {
  const gate = guardBi(await getAuthState());
  if (gate !== true) redirect(gate);
  const db = biDb();
  const daftar = await ambilLokasi(db);
  const pilihan = bacaPilihan((await searchParams).lokasi, daftar);
  // Mode gabungan memakai lokasi operasional pertama; saat ini hanya Properti A yang operasional.
  const lokasi = pilihan.mode === 'satu' ? pilihan.lokasi : daftar.find((l) => l.status === 'operasional') ?? null;
  const aktif = pilihan.mode === 'satu' ? pilihan.lokasi.locationId : '';

  if (!lokasi || lokasi.status === 'rencana') {
    return (
      <BiShell daftar={daftar} aktif={aktif}>
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{lokasi?.nama ?? 'Lokasi ini'} masih rencana: belum ada data operasional, jadi evaluasi tidak menampilkan angka. Gunakan Studi Kelayakan untuk merencanakannya.</p>
      </BiShell>
    );
  }

  const k = lokasi.locationKey;
  const hariIni = nowWib().slice(0, 10);
  const [agg, rentang, prospek, segmen, peristiwa] = await Promise.all([
    muatAgg(db, k), muatRentangHarga(db, k), muatBudgetProspek(db, k, 90, hariIni), muatPendapatanSegmen(db, k), daftarPeristiwa(db, k)
  ]);

  // Bulan berjalan belum lengkap: dibuang supaya YoY dan dekomposisi tidak membandingkan sebagian bulan dengan satu bulan penuh.
  const aggLengkap = agg.filter((r) => r.bulan < hariIni.slice(0, 7));
  const kecYoy = cukupUntukYoY(aggLengkap);
  const bulanTerakhir = aggLengkap.at(-1);
  const lalu = bulanTerakhir ? aggLengkap.find((r) => r.bulan === `${Number(bulanTerakhir.bulan.slice(0, 4)) - 1}${bulanTerakhir.bulan.slice(4)}`) : undefined;
  const dekom = bulanTerakhir && lalu ? dekomposisiPendapatan(lalu, bulanTerakhir) : null;

  const berlaku = rentang.filter((r) => r.sampai === null);
  const harga = rentang.map((r) => r.harga);
  const grid = harga.length ? Array.from({ length: 8 }, (_, i) => Math.round((Math.min(...harga) * 0.6 + ((Math.max(...harga) * 1.4 - Math.min(...harga) * 0.6) * i) / 7) / 50000) * 50000) : [];

  const kec = periksaKecukupan(rentang, peristiwa);
  // Rentang yang terganggu peristiwa atau kurang prospek dikosongkan agar pasangannya menjadi 'tidak terdefinisi', bukan dibandingkan.
  const dikecualikan = new Set([...kec.terganggu, ...kec.kurangProspek]);
  return (
    <BiShell daftar={daftar} aktif={aktif}>
      <h2 className="mb-4 text-base font-semibold">Evaluasi: {lokasi.nama}</h2>
      <EvaluasiTabs tab={[
        { id: 'pertumbuhan', judul: 'Pertumbuhan', isi: <TabPertumbuhan d={{ kecukupan: kecYoy, yoyPendapatan: yoy(aggLengkap, 'pendapatan'), yoyOkupansi: yoy(aggLengkap, 'okupansi'), dekomposisi: bulanTerakhir && dekom ? { bulan: bulanTerakhir.bulan, hasil: dekom } : null }} /> },
        { id: 'harga', judul: 'Harga vs Segmen', isi: <TabHargaSegmen d={{
          baris: berlaku.map((r) => ({ tipe: r.tipe, harga: r.harga, posisi: posisiHarga(r.harga, prospek.budget) })),
          kurva: kurvaKemauanMembayar(prospek.budget, grid), segmen: bandingSegmen(segmen), nBudget: prospek.budget.length, tanpaBudget: prospek.tanpaBudget
        }} /> },
        { id: 'elastisitas', judul: 'Elastisitas', isi: <TabElastisitas d={{ kecukupan: kec, hasil: kec.cukup ? elastisitasPerTipe(rentang.filter((r) => kec.tipeLolos.includes(r.tipe)).map((r) => (dikecualikan.has(`${r.tipe} sejak ${r.dari}`) ? { ...r, prospek: 0 } : r))) : [], peristiwa, lokasi: lokasi.locationId }} /> }
      ]} />
    </BiShell>
  );
}
