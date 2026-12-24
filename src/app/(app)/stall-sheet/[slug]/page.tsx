import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getPublishedMarket, requireOrganizer } from '@/lib/organizer';
import { isoDay } from '@/lib/offeringDays';
import { stallDesk } from '@/lib/stalls';
import { allowedOn, expectedOn, flatStalls, rosterDays, resolveDay, stallSize } from '@/lib/stallRules';
import { featureWords, longDay } from '@/components/stalls/bits';
import { PrintButton } from '@/components/stalls/PrintButton';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Stall sheet',
  robots: { index: false, follow: false },
};

const CELL = 'border border-zinc-300 px-2 py-1.5 align-top';

/**
 * The printable stall sheet for one market day: every stall in walking order
 * with its vendor, what they sell, and a box to tick. It sits outside the
 * dashboard frame so the browser prints the sheet and nothing else.
 */
export default async function StallSheetPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ day?: string | string[] }>;
}) {
  const { slug } = await params;
  const { day: rawDay } = await searchParams;
  const user = await requireOrganizer(`/stall-sheet/${slug}`);
  const market = await getPublishedMarket(slug);
  if (!market) notFound();
  const desk = await stallDesk(user, market);
  if (!desk) notFound();

  const day = isoDay(Array.isArray(rawDay) ? rawDay[0] : rawDay) ?? rosterDays(desk.vendors, desk.today, desk.weekdays, 1)[0] ?? desk.today;
  const { plan } = resolveDay(desk.assignments, day);
  const vendors = new Map(desk.vendors.map((vendor) => [vendor.id, vendor]));
  const said = new Map(desk.attendance.filter((row) => row.day === day).map((row) => [row.vendorId, row]));
  const stalls = flatStalls(desk.layout);
  const placed = new Set(Object.values(plan));
  const unplaced = desk.vendors.filter((vendor) => allowedOn(vendor, day) && !placed.has(vendor.id) && expectedOn(vendor.days, day, said.get(vendor.id)?.vendorStatus ?? null));
  const filled = stalls.filter((stall) => vendors.has(plan[stall.id])).length;

  return (
    <div className="mx-auto max-w-4xl bg-white p-4 text-zinc-900 sm:p-8 print:max-w-none print:p-0">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <a href={`/dashboard/markets/${market.slug}/stalls?tab=assign`} className="text-sm font-medium text-green-700 hover:underline">
          Back to stalls
        </a>
        <PrintButton />
      </div>
      <header className="mb-4 border-b-2 border-zinc-900 pb-2">
        <h1 className="text-xl font-bold">{market.name}</h1>
        <p className="text-sm">
          Stall sheet for {longDay(day)}. {filled} of {stalls.length} stalls filled.
        </p>
      </header>

      {stalls.length === 0 ? (
        <p className="text-sm">This market has no stall layout yet.</p>
      ) : (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-zinc-100 text-left">
              <th scope="col" className={`${CELL} w-16`}>Stall</th>
              <th scope="col" className={CELL}>Vendor</th>
              <th scope="col" className={CELL}>Sells</th>
              <th scope="col" className={CELL}>Stall notes</th>
              <th scope="col" className={`${CELL} w-12 text-center`}>Here</th>
            </tr>
          </thead>
          <tbody>
            {stalls.map((stall) => {
              const vendor = vendors.get(plan[stall.id]);
              const answer = vendor ? said.get(vendor.id)?.vendorStatus : null;
              const notes = [stallSize(stall), featureWords(stall.features), stall.note].filter(Boolean).join(', ');
              return (
                <tr key={stall.id} className="break-inside-avoid">
                  <td className={`${CELL} font-bold`}>{stall.label}</td>
                  <td className={CELL}>
                    {vendor ? vendor.name : <span className="text-zinc-400">Empty</span>}
                    {answer === 'not_coming' ? <span className="font-semibold"> (not coming)</span> : null}
                  </td>
                  <td className={CELL}>{vendor?.products.join(', ')}</td>
                  <td className={CELL}>{notes}</td>
                  <td className={CELL}>
                    <span className="mx-auto block size-5 border-2 border-zinc-700" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {unplaced.length > 0 ? (
        <p className="mt-4 text-sm">
          <span className="font-semibold">Expected without a stall:</span> {unplaced.map((vendor) => vendor.name).join(', ')}
        </p>
      ) : null}
    </div>
  );
}
