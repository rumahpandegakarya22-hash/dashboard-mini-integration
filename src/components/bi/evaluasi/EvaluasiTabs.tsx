'use client';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/bi/ui/tabs';

export default function EvaluasiTabs({ tab }: { tab: { id: string; judul: string; isi: React.ReactNode }[] }) {
  return (
    <Tabs defaultValue={tab[0].id} className="flex flex-col gap-4">
      <TabsList className="self-start">
        {tab.map((t) => <TabsTrigger key={t.id} value={t.id}>{t.judul}</TabsTrigger>)}
      </TabsList>
      {tab.map((t) => <TabsContent key={t.id} value={t.id} className="mt-0 flex flex-col gap-4">{t.isi}</TabsContent>)}
    </Tabs>
  );
}
