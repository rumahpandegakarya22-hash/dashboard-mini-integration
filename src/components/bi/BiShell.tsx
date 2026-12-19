import { Suspense } from 'react';
import type { Lokasi } from '@/lib/bi/lokasi';
import { TooltipProvider } from '@/components/bi/ui/tooltip';
import BiNav from './BiNav';
import BiTopbar from './BiTopbar';
import FilterLokasi from './FilterLokasi';
import Merek from './Merek';

export default function BiShell({ daftar, aktif, children }: { daftar: Lokasi[]; aktif: string; children: React.ReactNode }) {
  return (
    <TooltipProvider delayDuration={150}>
      <div className="min-h-screen lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="sticky top-0 hidden h-screen flex-col border-r bg-card/40 lg:flex">
          <Merek judul />
          <BiNav />
        </aside>
        <div className="flex min-w-0 flex-col">
          <Suspense fallback={null}>
            <BiTopbar filter={<FilterLokasi daftar={daftar} aktif={aktif} />} />
          </Suspense>
          <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 lg:px-8">{children}</main>
        </div>
      </div>
    </TooltipProvider>
  );
}
