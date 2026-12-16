import type { ReactNode } from 'react';
import Link from 'next/link';
import { LayoutGrid, Megaphone, Store } from 'lucide-react';
import { cn } from '@/lib/utils';

export function MarketHomeLinks({
  slug,
  liveUpdates,
  scheduledUpdates,
  vendorsWaiting,
}: {
  slug: string;
  liveUpdates: number;
  scheduledUpdates: number;
  vendorsWaiting: number;
}) {
  const base = `/dashboard/markets/${slug}`;
  const updates =
    liveUpdates > 0 ? `${liveUpdates} live` : scheduledUpdates > 0 ? `${scheduledUpdates} scheduled` : '';
  return (
    <nav aria-label="Run your market">
      <ul className="flex flex-wrap gap-2">
        <Tile href={`${base}/updates`} icon={<Megaphone />} label="Shopper updates" detail={updates} attention={false} />
        <Tile
          href={`${base}/vendors`}
          icon={<Store />}
          label="Vendors"
          detail={vendorsWaiting > 0 ? `${vendorsWaiting} to review` : ''}
          attention={vendorsWaiting > 0}
        />
        <Tile href={`${base}/stalls`} icon={<LayoutGrid />} label="Stalls" detail="" attention={false} />
      </ul>
    </nav>
  );
}

function Tile({
  href,
  icon,
  label,
  detail,
  attention,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  detail: string;
  attention: boolean;
}) {
  return (
    <li>
      <Link href={href} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800">
        <span aria-hidden="true" className="text-green-700 dark:text-green-400 [&_svg]:size-4">{icon}</span>
        {label}
        {detail ? <span className={cn('text-xs', attention && 'text-amber-800 dark:text-amber-200')}>{detail}</span> : null}
      </Link>
    </li>
  );
}
