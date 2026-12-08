import 'server-only';
import { cache } from 'react';
import { vendorOverview, type VendorApplicationView } from '@/lib/vendors';

/**
 * One vendor overview read per request, shared by the vendor layout (the
 * Markets count) and every page. Keyed on the session user object, which
 * `getSessionUser` already caches per request.
 */
export const cachedVendorOverview = cache(vendorOverview);

/** Still open, and missing a required document or holding a turned down one. */
export function needsDocument(application: VendorApplicationView): boolean {
  if (!application.market) return false;
  if (application.past) return false;
  if (application.status !== 'pending' && application.status !== 'approved' && application.status !== 'waitlisted') return false;
  return application.progress.missingRequired > 0 || application.progress.rejected > 0;
}

/**
 * Where "a market needs a document" should lead: straight to that market's
 * document list when there is only one, the markets page when there are several.
 */
export function documentFixHref(applications: readonly VendorApplicationView[]): string {
  const waiting = applications.filter(needsDocument);
  const only = waiting.length === 1 ? waiting[0].market : null;
  return only ? `/vendor/markets/apply?market=${only.slug}#documents` : '/vendor/markets';
}
