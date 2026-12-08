'use client';

import type { ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** A dollar amount field: the number pad with a decimal point on phones, and a $ in front. */
export function MoneyInput({ className, large, ...props }: ComponentProps<typeof Input> & { large?: boolean }) {
  return (
    <div className="relative">
      <span aria-hidden="true" className={cn('pointer-events-none absolute inset-y-0 left-3 flex items-center text-zinc-500 dark:text-zinc-400', large ? 'text-xl' : 'text-base')}>
        $
      </span>
      <Input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0"
        enterKeyHint="done"
        {...props}
        className={cn('pl-7 tabular-nums', large ? 'h-14 pl-8 text-2xl font-semibold md:text-2xl' : 'h-12 text-base md:text-base', className)}
      />
    </div>
  );
}
