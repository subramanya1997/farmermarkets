import Link from 'next/link';
import type { DirectoryStateSummary } from '@/lib/directoryVendors';
import { SITE_FRAME } from '@/lib/ui';

const linkClass =
  'flex items-baseline justify-between gap-2 rounded-md px-2 py-1.5 text-sm text-zinc-700 transition-colors hover:bg-white hover:text-green-700 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-green-400';

function Group({ title, states }: { title?: string; states: DirectoryStateSummary[] }) {
  if (!states.length) return null;
  return (
    <>
      {title && <h3 className="mt-6 mb-2 px-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</h3>}
      <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6">
        {states.map((state) => (
          <li key={state.slug}>
            <Link href={state.href} className={linkClass}>
              <span className="truncate">{state.name}</span>
              <span className="shrink-0 text-xs text-zinc-500 tabular-nums dark:text-zinc-400">{state.count.toLocaleString()}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Every state and province with vendors, A to Z, with how many each has. */
export function VendorStateList({ states, heading = 'Browse vendors by state' }: { states: DirectoryStateSummary[]; heading?: string }) {
  if (!states.length) return null;
  const byName = (a: DirectoryStateSummary, b: DirectoryStateSummary) => a.name.localeCompare(b.name, 'en');
  return (
    <section className="w-full border-t border-zinc-200 bg-zinc-50 py-10 sm:py-12 dark:border-zinc-800 dark:bg-zinc-900/50">
      <div className={SITE_FRAME}>
        <h2 className="mb-5 text-xl font-bold tracking-tight sm:text-2xl">{heading}</h2>
        <Group states={states.filter((s) => s.countryCode === 'US').sort(byName)} />
        <Group title="Canada" states={states.filter((s) => s.countryCode === 'CA').sort(byName)} />
      </div>
    </section>
  );
}
