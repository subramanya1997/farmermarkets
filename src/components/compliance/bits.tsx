/** Small presentational pieces the paperwork screens share. Server-safe: no hooks, no server-only imports. */
import type { ReactNode } from 'react';
import { AlertCircle, CalendarClock, CheckCircle2, Clock, FileQuestion } from 'lucide-react';
import type { ComplianceBucket, RequirementState } from '@/lib/complianceRules';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { cn } from '@/lib/utils';

type Tone = 'red' | 'amber' | 'sky' | 'green' | 'zinc';

const TONES: Record<Tone, string> = {
  red: 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200',
  amber: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200',
  sky: 'border-sky-200 bg-sky-50 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200',
  green: 'border-green-200 bg-green-50 text-green-900 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-200',
  zinc: 'border-zinc-200 bg-zinc-100 text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200',
};

export const BUCKETS: Record<ComplianceBucket, { label: string; tone: Tone; Icon: typeof Clock }> = {
  expired: { label: 'Expired', tone: 'red', Icon: AlertCircle },
  missing: { label: 'Missing', tone: 'amber', Icon: FileQuestion },
  waiting: { label: 'To review', tone: 'sky', Icon: Clock },
  expiring: { label: 'Expiring soon', tone: 'amber', Icon: CalendarClock },
  ok: { label: 'All good', tone: 'green', Icon: CheckCircle2 },
};

export function BucketPill({ bucket, className }: { bucket: ComplianceBucket; className?: string }) {
  const { label, tone, Icon } = BUCKETS[bucket];
  return (
    <span className={cn('inline-flex w-fit shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap', TONES[tone], className)}>
      <Icon aria-hidden="true" className="size-3.5" />
      {label}
    </span>
  );
}

/** The small organizer-only mark on a roster row. Never rendered on a public page. */
export function ExpiredPaperworkBadge() {
  return (
    <span className={cn('inline-flex w-fit shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap', TONES.red)}>
      <AlertCircle aria-hidden="true" className="size-3.5" />
      Expired paperwork
    </span>
  );
}

const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** "2027-05-31" as "May 31, 2027". */
export function formatDay(isoDay: string): string {
  const date = new Date(`${isoDay}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? isoDay : dayFormat.format(date);
}

/** How one requirement stands, in the organizer's words. */
export function organizerStateText(state: RequirementState, expiresOn: string | null): string {
  switch (state) {
    case 'missing':
      return 'missing';
    case 'sent_back':
      return 'sent back, no new copy yet';
    case 'asked':
      return 'you asked for a new copy';
    case 'needs_date':
      return 'has no expiry date';
    case 'expired':
      return expiresOn ? `expired ${formatDay(expiresOn)}` : 'expired';
    case 'waiting':
      return 'waiting for your review';
    case 'expiring':
      return expiresOn ? `expires ${formatDay(expiresOn)}` : 'expires soon';
    case 'ok':
      return expiresOn ? `good through ${formatDay(expiresOn)}` : 'good';
    default:
      return 'optional, not sent';
  }
}

export const STATE_TEXT_TONE: Record<RequirementState, string> = {
  missing: 'text-amber-900 dark:text-amber-200',
  sent_back: 'text-amber-900 dark:text-amber-200',
  asked: 'text-amber-900 dark:text-amber-200',
  needs_date: 'text-amber-900 dark:text-amber-200',
  expired: 'text-red-800 dark:text-red-300',
  waiting: 'text-sky-900 dark:text-sky-200',
  expiring: 'text-amber-900 dark:text-amber-200',
  ok: 'text-zinc-600 dark:text-zinc-400',
  optional: 'text-zinc-500 dark:text-zinc-400',
};

/** "Everyone" or "Eggs, Meat": who a rule is for. */
export function appliesToLabel(codes: readonly string[] | undefined): string {
  if (!codes || codes.length === 0) return 'Every vendor';
  return codes
    .map((code) => PRODUCT_LABELS[code as keyof typeof PRODUCT_LABELS])
    .filter(Boolean)
    .join(', ');
}

export function EmptyPanel({ icon, title, children, action }: { icon: ReactNode; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed border-zinc-300 bg-white px-5 py-8 text-center dark:border-zinc-700 dark:bg-zinc-900">
      <span className="flex size-11 items-center justify-center rounded-full bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400 [&_svg]:size-6">{icon}</span>
      <p className="mt-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</p>
      <p className="mt-1 max-w-md text-sm text-zinc-600 dark:text-zinc-400">{children}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** The paperwork page's tab from `?tab=`. */
export function readPaperworkTab(value: string | string[] | undefined): 'board' | 'rules' {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw === 'rules' ? 'rules' : 'board';
}
