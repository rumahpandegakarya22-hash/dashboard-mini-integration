'use client';

import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/bi/ui/sheet';
import BiNav, { halamanAktif } from './BiNav';
import Merek from './Merek';

export default function BiTopbar({ filter }: { filter: React.ReactNode }) {
  const h = halamanAktif(usePathname());
  return (
    <header className="sticky top-0 z-30 flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2 border-b bg-background/85 px-4 py-3 backdrop-blur lg:px-8">
      <Sheet>
        <SheetTrigger asChild>
          <button type="button" aria-label="Buka menu" className="inline-flex size-10 cursor-pointer items-center justify-center rounded-md border hover:bg-muted lg:hidden">
            <Menu className="size-5" aria-hidden />
          </button>
        </SheetTrigger>
        <SheetContent>
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <div className="flex h-full flex-col"><Merek /><BiNav /></div>
        </SheetContent>
      </Sheet>
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-lg font-semibold leading-tight">{h.judul}</h2>
        <p className="hidden truncate text-xs text-muted-foreground sm:block">{h.deskripsi}</p>
      </div>
      <div className="w-full sm:w-auto">{filter}</div>
    </header>
  );
}
