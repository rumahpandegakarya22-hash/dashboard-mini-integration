import { biDb } from '@/lib/bi/db';
import { ambilLokasi } from '@/lib/bi/lokasi';
import BiShell from '@/components/bi/BiShell';
import KalkulatorBisnis from '@/components/bi/kalkulator/KalkulatorBisnis';

export const dynamic = 'force-dynamic';

export default async function BiKalkulator() {
  return (
    <BiShell daftar={await ambilLokasi(biDb())} aktif="">
      <KalkulatorBisnis />
    </BiShell>
  );
}
