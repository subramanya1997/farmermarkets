import { ROLE_LABELS, type MarketRole } from '@/lib/marketRoles';
import { cn } from '@/lib/utils';

const TONES: Record<MarketRole, string> = {
  owner: 'border-green-200 bg-green-50 text-green-900 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-200',
  manager: 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200',
  helper: 'border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
};

/** A person's role on a market's team, as a small label. */
export function RolePill({ role, className }: { role: MarketRole; className?: string }) {
  return (
    <span className={cn('inline-flex w-fit shrink-0 items-center rounded-full border px-2 py-0.5 text-xs font-medium', TONES[role], className)}>
      {ROLE_LABELS[role]}
    </span>
  );
}
