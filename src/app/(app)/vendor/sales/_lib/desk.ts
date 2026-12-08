import 'server-only';
import { cache } from 'react';
import type { SessionUser } from '@/lib/organizer';
import { getMarketsByIds } from '@/lib/organizer';
import type { MarketRef } from '@/lib/vendors';
import { ownSalesReports, salesSettingsFor } from '@/lib/marketSales';
import { usToday } from '@/lib/offeringDays';
import { DEFAULT_SALES_SETTINGS, pastMarketDays, sellingWeekdays, unreportedDay, type SalesSettings } from '@/lib/salesRules';
import { cachedVendorOverview } from '../../_lib/overview';

/** One entry as the browser sees it: plain values only. */
export interface SalesReportView {
  id: string;
  day: string;
  absent: boolean;
  totalCents: number;
  cashCents: number | null;
  cardCents: number | null;
  snapCents: number | null;
  tokenCents: number | null;
  incentiveCents: number | null;
  note: string | null;
  /** True when the market typed this one in from a paper slip. */
  byMarket: boolean;
}

export interface SalesMarketDesk {
  market: MarketRef;
  /** Listed there now and the market is collecting reports: the form shows. */
  open: boolean;
  /** Listed, but the market turned reporting off. */
  paused: boolean;
  settings: SalesSettings;
  /** The market day we gently ask about, if one is missing. */
  askDay: string | null;
  /** Days offered as one-tap choices, newest first. */
  dayChoices: string[];
  reports: SalesReportView[];
}

export interface VendorSalesDesk {
  today: string;
  markets: SalesMarketDesk[];
}

/**
 * The vendor's sales desk: every market they are listed at, plus any market
 * they reported at before (history stays readable after they leave). One
 * read per request, shared by the vendor home page, the layout and /vendor/sales.
 */
export const vendorSalesDesk = cache(async (user: SessionUser): Promise<VendorSalesDesk> => {
  const today = usToday();
  const [overview, reports] = await Promise.all([cachedVendorOverview(user), ownSalesReports(user)]);
  const listed = overview.applications.filter((application) => application.market && application.status === 'approved');
  const listedIds = new Set(listed.map((application) => application.market!.id));
  const pastIds = [...new Set(reports.map((row) => row.marketId))].filter((id) => !listedIds.has(id));
  const [settings, pastMarkets] = await Promise.all([salesSettingsFor([...listedIds]), getMarketsByIds(pastIds)]);

  const viewsFor = (marketId: string): SalesReportView[] =>
    reports
      .filter((row) => row.marketId === marketId)
      .map((row) => ({
        id: row.id,
        day: row.day,
        absent: row.absent,
        totalCents: row.totalCents,
        cashCents: row.cashCents,
        cardCents: row.cardCents,
        snapCents: row.snapCents,
        tokenCents: row.tokenCents,
        incentiveCents: row.incentiveCents,
        note: row.note,
        byMarket: row.source === 'organizer',
      }));

  const markets: SalesMarketDesk[] = listed.map((application) => {
    const market = application.market!;
    const marketSettings = settings.get(market.id) ?? DEFAULT_SALES_SETTINGS;
    const views = viewsFor(market.id);
    const weekdays = sellingWeekdays(application.days, views.map((row) => row.day));
    const approvedOn = application.decidedAt ? application.decidedAt.toISOString().slice(0, 10) : null;
    // With no known selling days, offer the last few calendar days instead.
    const choices = weekdays.length ? pastMarketDays(today.to, weekdays, 4) : pastMarketDays(today.to, ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'], 3);
    return {
      market,
      open: marketSettings.enabled,
      paused: !marketSettings.enabled,
      settings: marketSettings,
      askDay: marketSettings.enabled ? unreportedDay({ today, weekdays, reportedDays: views.map((row) => row.day), approvedOn }) : null,
      dayChoices: choices,
      reports: views,
    };
  });

  for (const market of pastMarkets) {
    markets.push({
      market: { id: market.id, slug: market.slug, name: market.name, city: market.city || undefined, state: market.state || undefined },
      open: false,
      paused: false,
      settings: DEFAULT_SALES_SETTINGS,
      askDay: null,
      dayChoices: [],
      reports: viewsFor(market.id),
    });
  }
  return { today: today.to, markets };
});
