/**
 * The one way something in the review queue is decided. The admin's server
 * actions and the ops bot's API (src/lib/reviewBot.ts) both call this, so a
 * decision sends the same emails and notifications whoever makes it.
 *
 * It does not check who is asking: an action checks the admin session and a
 * route checks the bot token before calling it.
 */
import 'server-only';
import { revalidatePath } from 'next/cache';
import { decideBotAction } from './botActions';
import { decideChange, decideClaim, decidePhoto, markLegacySubmissionReviewed, reviewQueue, type ActionResult, type SessionUser } from './organizer';
import { decideApplication, decideDocument, decideVendorProfile } from './vendors';

interface Decision {
  id: string;
  approve: boolean;
  note?: string;
}

export type ReviewDecision =
  /** `quick` is the queue row's one-tap approve, which shows no edits or photos. */
  | (Decision & { kind: 'claim'; quick?: boolean })
  | (Decision & { kind: 'change' })
  | { kind: 'photo'; id: string; approve: boolean }
  | (Decision & { kind: 'bot_request' })
  /** An old contact-form claim can only be marked as handled. */
  | { kind: 'legacy_claim'; id: string; note?: string }
  /** `reviewedSubmittedAt` is the ISO time of the proposal the reviewer read. */
  | (Decision & { kind: 'vendor_profile'; reviewedSubmittedAt: string })
  | (Decision & { kind: 'vendor_application' | 'vendor_document'; vendorId: string });

function cleanNote(note: unknown): string | undefined {
  return typeof note === 'string' ? note.trim().slice(0, 1000) || undefined : undefined;
}

/** Approving a claim publishes what the claimant sent, so the quick path refuses when there is any. */
async function claimCarriesWork(id: string): Promise<boolean> {
  const queue = await reviewQueue();
  const claim = queue.claims.find((row) => row.claim.id === id)?.claim;
  if (!claim) return false;
  return (
    queue.changes.some(({ change }) => change.userId === claim.userId && change.marketId === claim.marketId) ||
    queue.photos.some((photo) => photo.uploadedBy === claim.userId && photo.marketId === claim.marketId)
  );
}

async function decide(reviewer: SessionUser, decision: ReviewDecision): Promise<ActionResult> {
  const id = String(decision.id);
  switch (decision.kind) {
    case 'claim':
      if (decision.quick && decision.approve && (await claimCarriesWork(id))) {
        return { ok: false, error: 'They sent an update or photo since this page loaded. Open Details to review it.' };
      }
      return decideClaim(reviewer, id, Boolean(decision.approve), cleanNote(decision.note));
    case 'change':
      return decideChange(reviewer, id, Boolean(decision.approve), cleanNote(decision.note));
    case 'photo':
      return decidePhoto(reviewer, id, Boolean(decision.approve));
    case 'bot_request':
      return decideBotAction(reviewer, id, Boolean(decision.approve), cleanNote(decision.note));
    case 'legacy_claim':
      return markLegacySubmissionReviewed(id, cleanNote(decision.note));
    case 'vendor_profile':
      return decideVendorProfile(reviewer, id, Boolean(decision.approve), cleanNote(decision.note), String(decision.reviewedSubmittedAt ?? ''));
    case 'vendor_application':
      return decideApplication(reviewer, id, Boolean(decision.approve), cleanNote(decision.note));
    case 'vendor_document':
      return decideDocument(reviewer, id, Boolean(decision.approve), cleanNote(decision.note));
  }
}

export async function decideReviewItem(reviewer: SessionUser, decision: ReviewDecision): Promise<ActionResult> {
  const result = await decide(reviewer, decision);
  const vendorId = decision.kind === 'vendor_profile' ? decision.id : 'vendorId' in decision ? decision.vendorId : null;
  // A vendor decision that failed changed nothing, so its page keeps what the admin typed.
  if (vendorId && !result.ok) return result;
  revalidatePath('/admin', 'layout');
  if (vendorId) revalidatePath(`/admin/vendors/${vendorId}`);
  return result;
}
