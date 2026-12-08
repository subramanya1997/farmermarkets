'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/** Reloads the page's data, for checking delivery again without leaving. */
export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button type="button" variant="ghost" onClick={() => start(() => router.refresh())} disabled={pending} className="h-10 text-zinc-600 dark:text-zinc-400">
      <RefreshCw aria-hidden="true" className={cn(pending && 'animate-spin')} />
      Check again
    </Button>
  );
}
