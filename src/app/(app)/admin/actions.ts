'use server';

/** Admin review actions. Each re-checks that the caller is an admin. */
import { revalidatePath } from 'next/cache';
import { marketService } from '@/app/api/markets/data';
import { searchMarkets } from '@/lib/marketSearch';
import { decideBotAction } from '@/lib/botActions';
import { nextReviewHref } from './_lib/next';
import { reviewQueue } from '@/lib/organizer';
import type { ListingSection } from '@/lib/listingEdits';
import {
  addManagerByEmail,
  adminPublish,
  getPublishedMarket,
  resetSections,
  decideChange,
  decideClaim,
  decidePhoto,
  getSessionUser,
  isAdmin,
  markLegacySubmissionReviewed,
  revokeManager,
  type ActionResult,
} from '@/lib/organizer';

async function admin() {
  const user = await getSessionUser();
  return isAdmin(user) ? user! : null;
}

/** A decision, plus where the next thing waiting for review is (null when the queue is clear). */
type Decided = ActionResult & { next?: string | null };

const NOT_ALLOWED: ActionResult = { ok: false, error: 'Not allowed.' };

function cleanNote(note: unknown): string | undefined {
  return typeof note === 'string' ? note.trim().slice(0, 1000) || undefined : undefined;
}

/**
 * `quick` is the queue row's one-tap approve, which shows no edits or photos.
 * It refuses when the claimant has sent some since the queue loaded, because
 * approving a claim publishes them.
 */
export async function decideClaimAction(id: string, approve: boolean, note?: string, quick = false): Promise<Decided> {
  const user = await admin();
  if (!user) return NOT_ALLOWED;
  if (quick && approve) {
    const queue = await reviewQueue();
    const claim = queue.claims.find((row) => row.claim.id === id)?.claim;
    const carriesWork =
      claim &&
      (queue.changes.some(({ change }) => change.userId === claim.userId && change.marketId === claim.marketId) ||
        queue.photos.some((photo) => photo.uploadedBy === claim.userId && photo.marketId === claim.marketId));
    if (carriesWork) return { ok: false, error: 'They sent an update or photo since this page loaded. Open Details to review it.' };
  }
  const result = await decideClaim(user, id, approve, cleanNote(note));
  revalidatePath('/admin', 'layout');
  return result.ok ? { ...result, next: await nextReviewHref() } : result;
}

export async function decideChangeAction(id: string, approve: boolean, note?: string): Promise<Decided> {
  const user = await admin();
  if (!user) return NOT_ALLOWED;
  const result = await decideChange(user, id, approve, cleanNote(note));
  revalidatePath('/admin', 'layout');
  return result.ok ? { ...result, next: await nextReviewHref() } : result;
}

export async function decidePhotoAction(photoId: string, approve: boolean): Promise<ActionResult> {
  const user = await admin();
  if (!user) return NOT_ALLOWED;
  const result = await decidePhoto(user, photoId, approve);
  revalidatePath('/admin', 'layout');
  return result;
}

/**
 * Approve every photo in `photoIds` in one go, for "Approve all". Photos sent
 * by someone whose claim is still waiting are left out: they are decided with
 * the claim, so a rejected claimant's photos never go live by this route.
 */
export async function approvePhotosAction(photoIds: string[]): Promise<ActionResult & { approved?: number }> {
  const user = await admin();
  if (!user) return NOT_ALLOWED;
  const wanted = new Set((Array.isArray(photoIds) ? photoIds : []).filter((id): id is string => typeof id === 'string').slice(0, 200));
  const queue = await reviewQueue();
  const claimed = new Set(queue.claims.map(({ claim }) => `${claim.userId}:${claim.marketId}`));
  const pending = queue.photos.filter((photo) => wanted.has(photo.id));
  const ids = pending.filter((photo) => !claimed.has(`${photo.uploadedBy}:${photo.marketId}`)).map((photo) => photo.id);
  const held = pending.length - ids.length;
  let approved = 0;
  // One at a time: each approval refreshes its market's pages.
  for (const id of ids) {
    const result = await decidePhoto(user, id, true);
    if (result.ok) approved += 1;
  }
  revalidatePath('/admin', 'layout');
  if (approved === 0) {
    return { ok: false, error: held ? 'These photos go with a claim that is still waiting. Decide the claim first.' : 'These photos were already reviewed.' };
  }
  const waitNote = held ? ` ${held} ${held === 1 ? 'waits' : 'wait'} with a claim.` : '';
  return { ok: true, approved, message: `${approved} ${approved === 1 ? 'photo' : 'photos'} published.${waitNote}` };
}

/** Approve or dismiss a removal or closure the outreach bot asked for. */
export async function decideBotActionAction(id: string, approve: boolean, note?: string): Promise<ActionResult> {
  const user = await admin();
  if (!user) return NOT_ALLOWED;
  const result = await decideBotAction(user, id, approve, cleanNote(note));
  revalidatePath('/admin', 'layout');
  return result;
}

export async function revokeManagerAction(marketId: string, userId: string): Promise<ActionResult> {
  const user = await admin();
  if (!user) return NOT_ALLOWED;
  const result = await revokeManager(marketId, userId);
  revalidatePath('/admin', 'layout');
  return result;
}

export async function markLegacyClaimHandledAction(id: string, note?: string): Promise<ActionResult> {
  const user = await admin();
  if (!user) return NOT_ALLOWED;
  const result = await markLegacySubmissionReviewed(id, cleanNote(note));
  revalidatePath('/admin', 'layout');
  return result;
}

export type AdminPublishResult = ActionResult | { ok: false; error: string; fieldErrors: { path: string; message: string }[] };

/** Admin edits publish immediately (no review). */
export async function adminPublishAction(slug: string, edits: unknown): Promise<AdminPublishResult> {
  const user = await admin();
  if (!user) return NOT_ALLOWED;
  const market = await getPublishedMarket(slug);
  if (!market) return { ok: false, error: 'We could not find that market.' };
  const result = await adminPublish(user, market, edits);
  revalidatePath(`/admin/markets/${slug}`);
  return result;
}

export async function resetSectionsAction(slug: string, sections: ListingSection[]): Promise<ActionResult> {
  const user = await admin();
  if (!user) return NOT_ALLOWED;
  const market = await getPublishedMarket(slug);
  if (!market || !Array.isArray(sections)) return { ok: false, error: 'We could not find that market.' };
  const result = await resetSections(user, market, sections.slice(0, 20));
  revalidatePath(`/admin/markets/${slug}`);
  return result;
}

export async function addManagerAction(slug: string, email: string): Promise<ActionResult> {
  const user = await admin();
  if (!user) return NOT_ALLOWED;
  const market = await getPublishedMarket(slug);
  if (!market || typeof email !== 'string' || email.length > 254) return { ok: false, error: 'Check the email address.' };
  const result = await addManagerByEmail(user, market, email);
  revalidatePath(`/admin/markets/${slug}`);
  return result;
}

export interface AdminMarketHit {
  slug: string;
  name: string;
  city?: string;
  state?: string;
}

/** Search every market, for the admin's "edit any market" box. */
export async function adminSearchMarketsAction(query: string): Promise<AdminMarketHit[]> {
  if (!(await admin())) return [];
  const text = typeof query === 'string' ? query.trim().slice(0, 100) : '';
  if (text.length < 2) return [];
  const markets = await marketService.getAllMarkets();
  return searchMarkets(markets, text)
    .slice(0, 20)
    .map((market) => ({ slug: market.slug, name: market.name, city: market.city, state: market.state }));
}
