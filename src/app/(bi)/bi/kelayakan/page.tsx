import { biDb } from '@/lib/bi/db';
import { ambilLokasi, bacaPilihan } from '@/lib/bi/lokasi';
import { daftarSkenario } from '@/lib/bi/kelayakan/simpan';
import BiShell from '@/components/bi/BiShell';
import KelayakanBisnis from '@/components/bi/kelayakan/KelayakanBisnis';
import { redirect } from 'next/navigation';
import { getAuthState } from '@/lib/core/auth';
import { guardBi } from '@/lib/bi/akses';

export const dynamic = 'force-dynamic';

export default async function BiKelayakan({ searchParams }: { searchParams: Promise<{ lokasi?: string }> }) {
  const gate = guardBi(await getAuthState());
  if (gate !== true) redirect(gate);
  const db = biDb();
  const daftar = await ambilLokasi(db);
  const pilihan = bacaPilihan((await searchParams).lokasi, daftar);
  const lokasi = pilihan.mode === 'satu' ? pilihan.lokasi : null;
  const awal = await daftarSkenario(db, lokasi?.locationKey ?? null);
  return (
    <BiShell daftar={daftar} aktif={lokasi?.locationId ?? ''}>
      <KelayakanBisnis key={lokasi?.locationId ?? ''} lokasi={lokasi?.locationId ?? ''} operasional={lokasi?.status === 'operasional'} awal={awal} />
    </BiShell>
  );
}
