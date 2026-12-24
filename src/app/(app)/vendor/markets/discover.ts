'use server';

import { z } from 'zod';
import { and, eq, inArray, count } from 'drizzle-orm';
import { getDb, dbSchema } from '@/db';
import { PRODUCT_CODES } from '@/lib/listingEdits';
import { matchForVendor } from '@/lib/vendorMatch';
import { readVendorDraft } from '@/lib/vendorProfile';
import { getSessionUser } from '@/lib/organizer';
import { getMarkets } from '@/lib/data';
import { marketWeekdays } from '@/lib/seo';
import { checklistsFor, deskVendor, marketsWithOrganizers } from '@/lib/vendors';
import { applySeason, seasonsForMarkets } from '@/lib/seasonsData';
import { marketDay } from '@/lib/seasonOffer';
import { approximate, discoveryCandidates, intakeStatus, publishedFees, visiblePin, type DiscoveryHit } from '@/lib/vendorDiscovery';

const criteria = z.object({
  categories: z.array(z.enum(PRODUCT_CODES)).max(PRODUCT_CODES.length).optional(),
  text: z.string().trim().max(100),
  center: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180) }).nullable(),
});

export async function findVendorMarkets(input: z.infer<typeof criteria>): Promise<DiscoveryHit[]> {
  const user = await getSessionUser();
  if (!user?.emailVerified) throw new Error('Sign in to find markets.');
  const { text, center, categories } = criteria.parse(input);
  if (text ? text.length < 2 : !center) return [];
  const candidates = discoveryCandidates(await getMarkets(), text, center && approximate(center));
  const ids = candidates.map(({ market }) => market.id);
  const managed = await marketsWithOrganizers(ids);
  // Include managed markets beyond the nearest directory results so the open filter works in dense cities.
  const selected = candidates.filter(({ market }, index) => index < 60 || managed.has(market.id));
  const [vendor, seasons, checks] = await Promise.all([
    deskVendor(user),
    seasonsForMarkets([...managed]), checklistsFor(selected.map(({ market }) => market.id)),
  ]);
  const profile = readVendorDraft(vendor?.profile ?? vendor?.proposed);
  const products = categories ?? profile.products;
  const capped = [...seasons.values()].flatMap(group => {
    const season = applySeason(group);
    return season?.id && products.some(code => season.categories.caps[code]) ? [season.id] : [];
  });
  const counts = new Map<string, Record<string, number>>();
  if (capped.length) {
    const a = dbSchema.vendorApplications;
    const approved = await getDb().select({ id: a.seasonId, code: a.category, n: count() })
      .from(a).where(and(inArray(a.seasonId, capped), eq(a.status, 'approved'))).groupBy(a.seasonId, a.category);
    for (const { id, code, n } of approved) {
      if (id && code) counts.set(id, { ...counts.get(id), [code]: n });
    }
  }
  return selected.map(({ market, miles }) => {
    const all = seasons.get(market.id);
    const season = all && (applySeason(all) ?? (all.upcoming && !all.upcoming.privateDraft ? all.upcoming : all.current));
    const status = intakeStatus(managed.has(market.id), checks.get(market.id)?.settings.accepting ?? true,
      season ?? null, season?.offer ? marketDay(season.offer.timezone) : '');
    return {
      pin: visiblePin(market),
      ...(status === 'open' && season && matchForVendor(market, season.categories,
        counts.get(season.id ?? '') ?? {}, products, profile.items)),
      slug: market.slug, name: market.name, city: market.city || undefined, state: market.state || undefined,
      miles: miles === null ? null : Math.round(miles * 10) / 10,
      weekdays: marketWeekdays(market).map(day => day.slice(0, 3)).join(', '),
      status, seasonId: status === 'open' ? season?.id ?? null : null,
      seasonName: status === 'open' && season?.offer ? season.name : undefined,
      fees: status === 'open' && season ? publishedFees(season.offer) : undefined,
      deadline: status === 'open' ? season?.applicationsCloseOn : null,
      opensOn: status === 'soon' ? season?.applicationsOpenOn : null,
    };
  });
}
