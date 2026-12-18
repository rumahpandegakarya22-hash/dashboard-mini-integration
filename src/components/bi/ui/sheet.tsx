'use client';
import * as React from 'react';
import * as SheetPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

export const Sheet = SheetPrimitive.Root;
export const SheetTrigger = SheetPrimitive.Trigger;
export const SheetTitle = SheetPrimitive.Title;
export const SheetClose = SheetPrimitive.Close;
export const SheetContent = ({ className, children, ...p }: React.ComponentProps<typeof SheetPrimitive.Content>) => (
  <SheetPrimitive.Portal>
    <div data-bi="" style={{ display: 'contents' }}>
    <SheetPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
    <SheetPrimitive.Content
      className={cn('fixed inset-y-0 left-0 z-50 w-72 border-r bg-card p-0 shadow-lg data-[state=open]:animate-in data-[state=open]:slide-in-from-left', className)} {...p}>
      {children}
      <SheetPrimitive.Close aria-label="Tutup menu" className="absolute right-3 top-3 cursor-pointer rounded-md p-1.5 text-muted-foreground hover:bg-muted"><X className="size-4" /></SheetPrimitive.Close>
    </SheetPrimitive.Content>
    </div>
  </SheetPrimitive.Portal>
);
