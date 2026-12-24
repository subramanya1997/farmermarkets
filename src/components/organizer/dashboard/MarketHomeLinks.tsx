import type { ReactNode } from 'react';
import Link from 'next/link';
import { Megaphone, Store } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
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
        {vendorsWaiting > 0 && (
          <Tile href={`${base}/vendors`} icon={<Store />} label="Vendors" detail={`${vendorsWaiting} to review`} attention />
        )}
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
    <li className="min-w-0">
      <Link href={href} className={buttonVariants({ variant: 'outline' })}>
        <span aria-hidden="true" className="text-green-700 dark:text-green-400 [&_svg]:size-4">{icon}</span>
        {label}
        {detail ? <span className={cn('text-xs', attention && 'text-amber-800 dark:text-amber-200')}>{detail}</span> : null}
      </Link>
    </li>
  );
}
