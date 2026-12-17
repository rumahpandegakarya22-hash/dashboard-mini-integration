import { redirect } from 'next/navigation';
import { getAuthState } from '@/lib/core/auth';
import { guardBi } from '@/lib/bi/akses';
import ChartTooltip from '@/components/charts/ChartTooltip';

export default async function BiLayout({ children }: { children: React.ReactNode }) {
  const s = await getAuthState();
  const gate = guardBi(s);
  if (gate !== true) redirect(gate);

  // Memakai tema dashboard supaya kartu, grafik, dan tombol tampil sama.
  return (
    <div data-app="dashboard" data-role="owner">
      {children}
      <ChartTooltip />
    </div>
  );
}
