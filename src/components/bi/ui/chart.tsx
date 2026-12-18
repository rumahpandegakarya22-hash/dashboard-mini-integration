'use client';
import * as React from 'react';
import * as Recharts from 'recharts';
import { cn } from '@/lib/utils';

export type ChartConfig = Record<string, { label: string; color: string; format?: (n: number) => string }>;

const Ctx = React.createContext<ChartConfig>({});

/** Warna tiap seri jadi variabel --color-<kunci>, dipakai grafik lewat var(--color-kunci). */
export function ChartContainer({ config, className, children }: { config: ChartConfig; className?: string; children: React.ReactElement }) {
  const gaya = Object.fromEntries(Object.entries(config).map(([k, v]) => [`--color-${k}`, v.color])) as React.CSSProperties;
  return (
    <Ctx.Provider value={config}>
      <div
        style={gaya}
        className={cn(
          'h-64 w-full text-xs [&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-cartesian-grid_line]:stroke-border/60 [&_.recharts-curve.recharts-tooltip-cursor]:stroke-border [&_.recharts-surface]:overflow-visible',
          className
        )}
      >
        <Recharts.ResponsiveContainer width="100%" height="100%">{children}</Recharts.ResponsiveContainer>
      </div>
    </Ctx.Provider>
  );
}

export const ChartTooltip = Recharts.Tooltip;
export const ChartLegend = Recharts.Legend;

interface Item { dataKey?: string | number; name?: string | number; value?: number | string; color?: string; payload?: Record<string, unknown> }

export function ChartTooltipContent({ active, payload, label, labelFormatter }: { active?: boolean; payload?: Item[]; label?: string | number; labelFormatter?: (l: string) => string }) {
  const config = React.useContext(Ctx);
  if (!active || !payload?.length) return null;
  const judul = label == null ? '' : labelFormatter ? labelFormatter(String(label)) : String(label);
  return (
    <div className="min-w-[10rem] rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      {judul && <div className="mb-1.5 font-medium">{judul}</div>}
      <div className="grid gap-1">
        {payload.map((p) => {
          const c = config[String(p.dataKey)];
          const n = Number(p.value);
          return (
            <div key={String(p.dataKey)} className="flex items-center gap-2">
              <span className="size-2 shrink-0 rounded-sm" style={{ background: c?.color ?? p.color }} />
              <span className="text-muted-foreground">{c?.label ?? String(p.name)}</span>
              <span className="tabular ml-auto font-medium">{Number.isFinite(n) ? (c?.format ? c.format(n) : n.toLocaleString('id-ID')) : String(p.value)}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ChartLegendContent({ payload }: { payload?: { dataKey?: string | number; value?: string }[] }) {
  const config = React.useContext(Ctx);
  return (
    <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
      {payload?.map((p) => {
        const c = config[String(p.dataKey)];
        return (
          <div key={String(p.dataKey)} className="flex items-center gap-1.5 text-muted-foreground">
            <span className="size-2 rounded-sm" style={{ background: c?.color }} />
            {c?.label ?? p.value}
          </div>
        );
      })}
    </div>
  );
}
