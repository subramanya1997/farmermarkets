'use server';

/**
 * Server actions for an organizer's season: its dates, application form and
 * categories, starting next season, the changeover, and the wait-list. Each
 * one re-checks the session; src/lib/seasons.ts checks that the account
 * manages the market and that every id really belongs to it.
 */
import { revalidatePath } from 'next/cache';
import { getPublishedMarket, getSessionUser } from '@/lib/organizer';
import {
  inviteReturningVendors,
  makeSeasonCurrent,
  moveOnWaitlist,
  saveOffer,
  saveSeasonCategories,
  saveSeasonDetails,
  saveSeasonQuestions,
  startNextSeason,
  waitlistApplication,
} from '@/lib/seasons';
import { nextPendingApplicationId, type VendorActionResult } from '@/lib/vendors';

async function context(slug: string) {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { error: { ok: false as const, error: 'Your session ended. Sign in again to continue.' } };
  const market = await getPublishedMarket(String(slug));
  if (!market) return { error: { ok: false as const, error: 'We could not find that market.' } };
  return { user, market };
}

const id = (value: unknown): string | null => (typeof value === 'string' && value ? value.slice(0, 40) : null);

/** `seasonId`: the upcoming season's id, or null for the current season. */
export async function saveSeasonDetailsAction(slug: string, seasonId: string | null, details: unknown, version?: number): Promise<VendorActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  return saveSeasonDetails(found.user, found.market, id(seasonId), details, version);
}

export async function saveSeasonQuestionsAction(slug: string, seasonId: string | null, questions: unknown, version?: number): Promise<VendorActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  return saveSeasonQuestions(found.user, found.market, id(seasonId), questions, version);
}

export async function saveSeasonCategoriesAction(slug: string, seasonId: string | null, categories: unknown, version?: number): Promise<VendorActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  return saveSeasonCategories(found.user, found.market, id(seasonId), categories, version);
}

export async function startNextSeasonAction(slug: string): Promise<VendorActionResult & { seasonId?: string }> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  return startNextSeason(found.user, found.market);
}

export async function makeSeasonCurrentAction(slug: string, seasonId: string): Promise<VendorActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  return makeSeasonCurrent(found.user, found.market, String(seasonId));
}

export async function inviteReturningVendorsAction(slug: string): Promise<VendorActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  return inviteReturningVendors(found.user, found.market);
}

/** `next` is the path of the next application waiting on this market, when there is one. */
export async function waitlistApplicationAction(slug: string, applicationId: string, note?: string): Promise<VendorActionResult & { next?: string | null }> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const clean = typeof note === 'string' ? note.trim().slice(0, 1000) || undefined : undefined;
  const result = await waitlistApplication(found.user, found.market, String(applicationId), clean);
  if (!result.ok) return result;
  const nextId = await nextPendingApplicationId(found.market.id);
  return { ...result, next: nextId ? `/dashboard/markets/${found.market.slug}/vendors/${nextId}` : null };
}

export async function moveOnWaitlistAction(slug: string, applicationId: string, direction: 'up' | 'down'): Promise<VendorActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await moveOnWaitlist(found.user, found.market, String(applicationId), direction === 'up' ? 'up' : 'down');
  if (result.ok) revalidatePath(`/dashboard/markets/${found.market.slug}/vendors`);
  return result;
}

export async function saveOfferAction(slug: string, seasonId: string | null, version: number,
  mode: 'save' | 'publish' | 'pause' | 'resume', offer: unknown): Promise<VendorActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  return saveOffer(found.user, found.market, id(seasonId), version, mode, offer);
}
