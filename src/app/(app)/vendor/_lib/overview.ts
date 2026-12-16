import 'server-only';
import { unreadMessageCount } from '@/lib/marketMessages';
import { applicationHref, missingCategory, missingQuestions } from '@/lib/vendorDashboard';
import { cache } from 'react';
import { vendorOverview, type VendorApplicationView } from '@/lib/vendors';

/**
 * One vendor overview read per request, shared by the vendor layout (the
 * Markets count) and every page. Keyed on the session user object, which
 * `getSessionUser` already caches per request.
 */
export const vendorUnread = cache(unreadMessageCount);
export const cachedVendorOverview = cache(vendorOverview);

/** Still open, and missing a required document or holding a turned down one. */
export function needsDocument(application: VendorApplicationView): boolean {
  if (!application.market) return false;
  if (application.past) return false;
  if (application.status !== 'pending' && application.status !== 'approved' && application.status !== 'waitlisted') return false;
  return application.progress.missingRequired > 0 || application.progress.rejected > 0;
}

export function needsAction(application: VendorApplicationView) {
  return needsDocument(application) || missingCategory(application) || missingQuestions(application) > 0;
}

export function actionHref(application: VendorApplicationView) {
  const anchor = missingQuestions(application) ? '#questions' : missingCategory(application) ? '#category' : needsDocument(application) ? '#documents' : '';
  return applicationHref(application) + anchor;
}
