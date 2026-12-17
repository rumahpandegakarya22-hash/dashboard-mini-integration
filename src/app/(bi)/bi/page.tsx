import { biDb } from '@/lib/bi/db';
import { ambilLokasi, bacaPilihan } from '@/lib/bi/lokasi';
import BiShell from '@/components/bi/BiShell';

export const dynamic = 'force-dynamic';

export default async function BiRingkasan({ searchParams }: { searchParams: Promise<{ lokasi?: string }> }) {
  const daftar = await ambilLokasi(biDb());
  const pilihan = bacaPilihan((await searchParams).lokasi, daftar);
  const aktif = pilihan.mode === 'satu' ? pilihan.lokasi.locationId : '';
  return (
    <BiShell daftar={daftar} aktif={aktif}>
      <p>Ringkasan segera hadir.</p>
    </BiShell>
  );
}
