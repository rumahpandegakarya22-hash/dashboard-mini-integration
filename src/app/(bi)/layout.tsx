import { redirect } from 'next/navigation';
import { getAuthState } from '@/lib/core/auth';
import { guardBi } from '@/lib/bi/akses';

export default async function BiLayout({ children }: { children: React.ReactNode }) {
  const s = await getAuthState();
  const gate = guardBi(s);
  if (gate !== true) redirect(gate);

  return <div data-bi="">{children}</div>;
}
