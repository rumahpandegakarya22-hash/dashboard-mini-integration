import { biDb } from '@/lib/bi/db';
import { ambilLokasi } from '@/lib/bi/lokasi';
import BiShell from '@/components/bi/BiShell';
import KalkulatorBisnis from '@/components/bi/kalkulator/KalkulatorBisnis';
import { redirect } from 'next/navigation';
import { getAuthState } from '@/lib/core/auth';
import { guardBi } from '@/lib/bi/akses';

export const dynamic = 'force-dynamic';

export default async function BiKalkulator() {
  const gate = guardBi(await getAuthState());
  if (gate !== true) redirect(gate);
  return (
    <BiShell daftar={await ambilLokasi(biDb())} aktif="">
      <KalkulatorBisnis />
    </BiShell>
  );
}
