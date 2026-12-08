/**
 * The admin's audit feed for self-serve publishing: everything a market's
 * own team published without review, what was there before, and a way to
 * undo it. Also the per-market switch that puts a market back under review.
 *
 * Entries are written by the code that publishes (`auditInsert` /
 * `recordAudit` in ./marketSettings.ts). What `before` and `after` hold:
 *
 * - listing: `before = { shown, override }`, both `{ section: value | null }`
 *   (`shown` is what the page said, `override` what the organizer layer
 *   held); `after` is the `ListingEdits` that were published.
 * - photo_added: `after = { url, alt }`, `refId` the photo.
 * - photo_removed: `before = { alt }`. The file is deleted, so no undo.
 * - update_posted / update_edited: `{ body, startsAt, endsAt }`, `refId` the update.
 */
import 'server-only';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import type { FarmerMarket } from '@/app/api/markets/data';
import {
  accountsByIds,
  currentOverride,
  deleteBlob,
  getMarketsByIds,
  isAdmin,
  revalidateMarket,
  upsertOverride,
  type ActionResult,
  type SessionUser,
} from './organizer';
import { LISTING_SECTIONS, SECTION_LABELS, listingEditsSchema, type ListingEdits, type ListingSection } from './listingEdits';
import { updateMarketSettings, type AuditKind } from './marketSettings';
import { notify } from './notify';

const { marketAuditLog, marketOverrides, marketChangeRequests, marketPhotos, marketUpdates } = dbSchema;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Kinds an admin can undo. A removed photo's file is gone for good. */
const REVERTIBLE: readonly string[] = ['listing', 'photo_added', 'update_posted', 'update_edited'] satisfies AuditKind[];

export interface AuditFeedEntry {
  id: string;
  kind: string;
  summary: string;
  createdAt: Date;
  market: { id: string; slug: string; name: string; place: string } | null;
  actor: { name: string; email: string } | null;
  /** Listing entries: the sections that changed, with what the page showed before and after. */
  listing: { sections: ListingSection[]; before: ListingEdits; after: ListingEdits } | null;
  /** Photo entries. */
  photo: { url: string | null; alt: string | null } | null;
  /** Shopper update entries. */
  update: { before: string | null; after: string | null } | null;
  revertedAt: Date | null;
  revertible: boolean;
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}

/** Keeps the sections that are valid on their own, so one odd value never hides the rest. */
function editsFrom(value: unknown): ListingEdits {
  const source = record(value);
  const edits: ListingEdits = {};
  for (const section of LISTING_SECTIONS) {
    if (source[section] === null || source[section] === undefined) continue;
    const parsed = listingEditsSchema.safeParse({ [section]: source[section] });
    if (parsed.success) Object.assign(edits, parsed.data);
  }
  return edits;
}

/** Newest first. Pass a market id for one market's entries. */
export async function auditFeed(options: { marketId?: string; limit?: number } = {}): Promise<AuditFeedEntry[]> {
  const rows = await getDb()
    .select()
    .from(marketAuditLog)
    .where(options.marketId ? eq(marketAuditLog.marketId, options.marketId) : undefined)
    .orderBy(desc(marketAuditLog.createdAt))
    .limit(Math.min(options.limit ?? 60, 200));
  const [markets, accounts] = await Promise.all([
    getMarketsByIds([...new Set(rows.map((row) => row.marketId))]),
    accountsByIds(rows.map((row) => row.actorId)),
  ]);
  const marketById = new Map(markets.map((market) => [market.id, market]));
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  return rows.map((row) => {
    const market = marketById.get(row.marketId);
    const actor = accountById.get(row.actorId);
    const before = record(row.before);
    const after = record(row.after);
    const listingAfter = row.kind === 'listing' ? editsFrom(after) : null;
    return {
      id: row.id,
      kind: row.kind,
      summary: row.summary,
      createdAt: row.createdAt,
      market: market
        ? { id: market.id, slug: market.slug, name: market.name, place: [market.city, market.state].filter(Boolean).join(', ') }
        : null,
      actor: actor ? { name: actor.name, email: actor.email } : null,
      listing: listingAfter
        ? {
            sections: LISTING_SECTIONS.filter((section) => after[section] !== undefined),
            before: editsFrom(before.shown),
            after: listingAfter,
          }
        : null,
      photo: row.kind === 'photo_added' || row.kind === 'photo_removed' ? { url: text(after.url), alt: text(after.alt) ?? text(before.alt) } : null,
      update: row.kind === 'update_posted' || row.kind === 'update_edited' ? { before: text(before.body), after: text(after.body) } : null,
      revertedAt: row.revertedAt,
      revertible: REVERTIBLE.includes(row.kind) && row.revertedAt === null && Boolean(market),
    };
  });
}

/**
 * Undo one entry: the listing sections go back to what they were, an added
 * photo comes down, a posted update is withdrawn, an edited one gets its
 * old words back. The entry is claimed first (`reverted_at` still null), so
 * two admins tapping at once undo it once.
 */
export async function revertAuditEntry(admin: SessionUser, id: string): Promise<ActionResult> {
  if (!isAdmin(admin)) return { ok: false, error: 'Not allowed.' };
  if (!UUID.test(id)) return { ok: false, error: 'Unknown entry.' };
  const db = getDb();
  const [entry] = await db.select().from(marketAuditLog).where(eq(marketAuditLog.id, id)).limit(1);
  if (!entry) return { ok: false, error: 'Unknown entry.' };
  if (!REVERTIBLE.includes(entry.kind)) return { ok: false, error: 'This one cannot be undone from here.' };
  const [market] = await getMarketsByIds([entry.marketId]);
  if (!market) return { ok: false, error: 'That market is no longer in the directory.' };

  const now = new Date();
  const [claimed] = await db
    .update(marketAuditLog)
    .set({ revertedAt: now, revertedBy: admin.id })
    .where(and(eq(marketAuditLog.id, id), isNull(marketAuditLog.revertedAt)))
    .returning({ id: marketAuditLog.id });
  if (!claimed) return { ok: false, error: 'This was already undone.' };

  const before = record(entry.before);
  const after = record(entry.after);
  let done = '';

  if (entry.kind === 'listing') {
    const sections = LISTING_SECTIONS.filter((section) => after[section] !== undefined);
    const restore = editsFrom(before.override);
    const next: ListingEdits = { ...((await currentOverride(market.id)) ?? {}) };
    for (const section of sections) {
      if (restore[section] === undefined) delete next[section];
      else Object.assign(next, { [section]: restore[section] });
    }
    const history = db.insert(marketChangeRequests).values({
      marketId: market.id,
      userId: admin.id,
      // The values the page shows again.
      changes: Object.fromEntries(sections.map((section) => [section, record(before.shown)[section] ?? null]).filter(([, value]) => value !== null)),
      status: 'approved',
      reviewNote: 'Undone by an admin',
      reviewedAt: now,
      reviewedBy: admin.id,
      updatedAt: now,
    });
    if (Object.keys(next).length === 0) {
      await db.batch([db.delete(marketOverrides).where(eq(marketOverrides.marketId, market.id)), history]);
    } else {
      await db.batch([upsertOverride(market.id, next, admin.id, now), history]);
    }
    done = `Put back: ${sections.map((section) => SECTION_LABELS[section]).join(', ')}.`;
  } else if (entry.kind === 'photo_added') {
    const photoId = entry.refId ?? '';
    const [photo] = UUID.test(photoId)
      ? await db
          .update(marketPhotos)
          .set({ status: 'rejected', reviewedAt: now })
          .where(and(eq(marketPhotos.id, photoId), eq(marketPhotos.marketId, market.id), inArray(marketPhotos.status, ['approved', 'pending'])))
          .returning({ url: marketPhotos.blobUrl })
      : [];
    if (photo) await deleteBlob(photo.url);
    done = photo ? 'Photo taken down.' : 'The photo was already gone.';
  } else {
    const updateId = entry.refId ?? '';
    if (!UUID.test(updateId)) return { ok: true, message: 'Nothing left to undo.' };
    const open = and(eq(marketUpdates.id, updateId), eq(marketUpdates.marketId, market.id), isNull(marketUpdates.withdrawnAt));
    if (entry.kind === 'update_posted') {
      await db.update(marketUpdates).set({ withdrawnAt: now, updatedAt: now }).where(open);
      done = 'Update withdrawn.';
    } else {
      const body = text(before.body);
      const startsAt = new Date(String(before.startsAt));
      const endsAt = new Date(String(before.endsAt));
      if (body && !Number.isNaN(startsAt.getTime()) && !Number.isNaN(endsAt.getTime())) {
        await db.update(marketUpdates).set({ body, startsAt, endsAt, updatedAt: now }).where(open);
      }
      done = 'Update put back to what it said before.';
    }
  }

  await revalidateMarket(market.slug);
  if (entry.actorId !== admin.id) {
    await notify({
      to: entry.actorId,
      kind: 'listing_decided',
      title: `We undid a change to ${market.name}`,
      body: entry.summary,
      href: `/dashboard/markets/${market.slug}`,
      marketId: market.id,
    });
  }
  return { ok: true, message: done };
}

/** Admin: put a market back under review, or let its team publish again. */
export async function setMarketReviewRequired(admin: SessionUser, market: FarmerMarket, required: boolean): Promise<ActionResult> {
  if (!isAdmin(admin)) return { ok: false, error: 'Not allowed.' };
  await updateMarketSettings(market.id, { reviewRequired: required }, admin.id);
  return {
    ok: true,
    message: required ? 'Under review. Their edits and photos wait for you again.' : 'Self-serve. Their edits and photos publish right away.',
  };
}
