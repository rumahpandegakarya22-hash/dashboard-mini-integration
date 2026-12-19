import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = ({ className, type, ...p }: React.ComponentProps<'input'>) => (
  <input
    type={type}
    className={cn('flex h-10 w-full rounded-md border border-input bg-muted/40 px-3 text-sm transition-colors placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50', className)}
    {...p}
  />
);
