import Link from 'next/link';
import { marketDay } from '@/lib/seasonOffer';
import { planSeason } from '@/lib/seasonPlanning';
import type { VendorDesk } from '@/lib/vendors';
import { formatDay } from '../season/bits';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const price = (cents: number) => usd.format(cents / 100);

/** A read-only projection for the selected season. No contacts or payment details leave the server. */
export function SeasonPlan({ desk, base }: { desk: VendorDesk; base: string }) {
  const { offer } = desk.season;
  if (!offer || !desk.applications.some(row => row.booking)) return null;
  const plan = planSeason(desk.applications, offer.dates, marketDay(offer.timezone));
  const { next, tasks } = plan;
  return (
    <section className="rounded-xl border bg-card px-4 py-3 text-sm" aria-label="Season overview">
      {next && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{formatDay(next.date)}</h3>
          <p>{next.vendors} confirmed · {next.spaces} {next.spaces === 1 ? 'space' : 'spaces'} · {next.requested} requested</p>
        </div>
      )}
      {tasks.length > 0 && desk.season.status !== 'past' && (
        <details className="my-1">
          <summary className="cursor-pointer py-2 font-medium text-green-800 dark:text-green-300">
            {tasks.length} {tasks.length === 1 ? 'vendor needs' : 'vendors need'} attention
          </summary>
          <ul className="max-h-60 divide-y overflow-auto">
            {tasks.map(task => (
              <li key={task.id}>
                <Link prefetch={false} href={base + '/' + task.id} className="block py-2 hover:underline">
                  <span className="font-medium">{task.vendor}</span>
                  <span className="block text-muted-foreground">{task.reason}</span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      )}
      <details>
        <summary className="cursor-pointer py-2 font-medium">Schedule and fee estimates</summary>
        <p className="mb-3 text-muted-foreground">
          Based on signed applications and approved dates. Excludes withdrawn and older unconfigured applications. No payments are collected.
        </p>
        <dl className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[['Review fees', plan.review], ['Membership', plan.membership], ['Stall fees', plan.booths],
            ['Estimated total', plan.review + plan.membership + plan.booths]].map(([label, value]) => (
            <div key={label} className="rounded-lg bg-muted p-2">
              <dt className="text-xs">{label}</dt><dd className="font-medium tabular-nums">{price(Number(value))}</dd>
            </div>
          ))}
        </dl>
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-right text-xs tabular-nums [&_th]:px-1.5 [&_td]:px-1.5">
            <thead className="sticky top-0 bg-card">
              <tr><th className="text-left">Date</th><th>Vendors</th><th>Spaces</th><th title="Requested spaces">Requests</th><th>Stall fees</th></tr>
            </thead>
            <tbody>
              {plan.schedule.map(day => (
                <tr key={day.date} className="border-t">
                  <td className="py-2 text-left">{formatDay(day.date)}</td><td>{day.vendors}</td><td>{day.spaces}</td>
                  <td>{day.requested}</td><td>{price(day.estimate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="pt-2 text-xs text-muted-foreground">Requested spaces still need a date or vendor decision. Placement is managed in Stalls.</p>
      </details>
    </section>
  );
}
