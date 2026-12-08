/**
 * Small pieces the stall screens share. No hooks and no server-only imports,
 * so pages and client components can both use them.
 */
import { Car, Droplets, Plug, Scaling, TreeDeciduous } from 'lucide-react';
import { FEATURE_LABEL, WEEKDAY_LABEL, type StallFeature } from '@/lib/stallRules';
import { weekdayOf } from '@/lib/offeringDays';
import { cn } from '@/lib/utils';

const FEATURE_ICON: Record<StallFeature, typeof Plug> = {
  power: Plug,
  shade: TreeDeciduous,
  water: Droplets,
  corner: Scaling,
  vehicle: Car,
};

/** The little icons after a stall's label: power, shade and so on, each with a spoken name. */
export function FeatureIcons({ features, className }: { features: readonly string[]; className?: string }) {
  const known = features.filter((feature): feature is StallFeature => feature in FEATURE_ICON);
  if (known.length === 0) return null;
  return (
    <span className={cn('inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400', className)}>
      {known.map((feature) => {
        const Icon = FEATURE_ICON[feature];
        return (
          <span key={feature} title={FEATURE_LABEL[feature]}>
            <Icon aria-hidden="true" className="size-3.5" />
            <span className="sr-only">{FEATURE_LABEL[feature]}</span>
          </span>
        );
      })}
    </span>
  );
}

export function featureWords(features: readonly string[]): string {
  return features
    .filter((feature): feature is StallFeature => feature in FEATURE_LABEL)
    .map((feature) => FEATURE_LABEL[feature])
    .join(', ');
}

/** The square badge a stall's label sits in. */
export function StallBadge({ label, tone = 'plain', className }: { label: string; tone?: 'plain' | 'taken' | 'muted'; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-9 min-w-11 shrink-0 items-center justify-center rounded-md border px-1.5 text-sm font-semibold tabular-nums',
        tone === 'taken' && 'border-green-700 bg-green-700 text-white dark:border-green-600 dark:bg-green-700',
        tone === 'plain' && 'border-zinc-300 bg-white text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100',
        tone === 'muted' && 'border-dashed border-zinc-300 bg-zinc-50 text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400',
        className,
      )}
    >
      {label}
    </span>
  );
}

const DAY = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const LONG = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

const at = (day: string) => new Date(`${day}T00:00:00Z`);

/** "Sat, Dec 12". */
export const dayLabel = (day: string) => DAY.format(at(day));
/** "Dec 12". */
export const shortDay = (day: string) => SHORT.format(at(day));
/** "Saturday, December 12". */
export const longDay = (day: string) => LONG.format(at(day));
/** "Saturday". */
export const weekdayName = (day: string) => WEEKDAY_LABEL[weekdayOf(day)] ?? '';

/** "Today", "Tomorrow" or "Sat, Dec 12", against the reader's own date. */
export function relativeDay(day: string, today: string): string {
  if (day === today) return 'Today';
  const tomorrow = new Date(at(today).getTime() + 86_400_000).toISOString().slice(0, 10);
  return day === tomorrow ? 'Tomorrow' : dayLabel(day);
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The scrolling strip of day chips. */
export const DAY_CHIP =
  'inline-flex min-h-11 shrink-0 flex-col items-center justify-center rounded-lg border px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-green-700/40 sm:min-h-10';
export const DAY_CHIP_ON = 'border-green-700 bg-green-700 text-white dark:border-green-600 dark:bg-green-700';
export const DAY_CHIP_OFF = 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300';

export const CARD = 'rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900';
export const GREEN_BUTTON = 'bg-green-700 text-white hover:bg-green-800 dark:bg-green-700 dark:hover:bg-green-600';
