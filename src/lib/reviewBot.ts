/**
 * The ops bot's side of the admin review queue (docs/review-bot.md): what is
 * waiting, with enough detail to judge it, and deciding one item. The queue
 * is the one /admin/review shows and decisions go through
 * `decideReviewItem`, the same call the admin's buttons make.
 *
 * What the bot may not do is settled here: anything that takes a listing
 * down stays with an admin, and so do vendors at markets that have their own
 * organizer, who are not in the admin's queue to begin with.
 */
import 'server-only';
import { organizerIntake } from './applicationAccess';
import { and, eq, inArray } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import type { FarmerMarket } from '@/app/api/markets/data';
import { describeBotAction } from './botActions';
import { changedSections, listingEditsSchema } from './listingEdits';
import { diffSections, diffValues } from './listingBotRequests';
import { OPS_BOT, emailDomainHint, getMarketsByIds, getPublishedMarket, reviewQueue } from './organizer';
import { listingEditsFromMarket } from './organizerOverlay';
import { REVIEW_KINDS, queueItemId, rowIdOf, type ReviewKind } from './reviewBotRequests';
import { decideReviewItem, type ReviewDecision } from './reviewDecisions';
import { absoluteUrl } from './site';
import { VENDOR_PROFILE_FIELDS, type VendorProfile } from './vendorProfile';
import { vendorQueueDetails, vendorReviewQueue, type MarketRef } from './vendors';

const { botActions, marketChangeRequests, marketClaims, marketPhotos, submissions, vendorApplications, vendorDocumentSubmissions, vendors } = dbSchema;

/** Requests that take a listing off the site or close it for good. Approving one is for an admin only. */
const ADMIN_ONLY_REQUESTS: readonly string[] = ['remove_listing', 'close_listing', 'merge_redirect'];

interface Refusal {
  status: 403 | 409;
  reason: string;
}

export interface ReviewItem {
  id: string;
  kind: ReviewKind;
  created_at: string | null;
  market: { id: string; slug: string; name: string; city: string | null; state: string | null; url: string } | null;
  vendor: { id: string; name: string; email: string } | null;
  submitted_by: { name: string | null; email: string | null } | null;
  can_approve: boolean;
  can_deny: boolean;
  /** Why the bot cannot approve this one, or null. */
  blocked_reason: string | null;
  review_url: string;
  detail: Record<string, unknown>;
}

interface QueueEntry {
  item: ReviewItem;
  refusal: Refusal | null;
  /** The call that decides it, short of the verdict. */
  target: { vendorId?: string; reviewedSubmittedAt?: string };
}

function marketJson(market: FarmerMarket | MarketRef | null | undefined): ReviewItem['market'] {
  if (!market) return null;
  return { id: market.id, slug: market.slug, name: market.name, city: market.city || null, state: market.state || null, url: absoluteUrl(`/markets/${market.slug}`) };
}

function entry(
  kind: ReviewKind,
  id: string,
  createdAt: Date | null,
  reviewPath: string,
  rest: Pick<ReviewItem, 'detail'> & Partial<Pick<ReviewItem, 'market' | 'vendor' | 'submitted_by'>>,
  options: { refusal?: Refusal | null; canDeny?: boolean; target?: QueueEntry['target'] } = {},
): QueueEntry {
  const refusal = options.refusal ?? null;
  return {
    item: {
      id,
      kind,
      created_at: createdAt?.toISOString() ?? null,
      market: rest.market ?? null,
      vendor: rest.vendor ?? null,
      submitted_by: rest.submitted_by ?? null,
      can_approve: !refusal,
      can_deny: options.canDeny ?? true,
      blocked_reason: refusal?.reason ?? null,
      review_url: absoluteUrl(reviewPath),
      detail: rest.detail,
    },
    refusal,
    target: options.target ?? {},
  };
}

function text(payload: unknown, key: string): string | null {
  const value = payload && typeof payload === 'object' ? (payload as Record<string, unknown>)[key] : null;
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

async function operatorEntries(): Promise<QueueEntry[]> {
  const queue = await reviewQueue();
  const claimFor = (userId: string | null, marketId: string) =>
    queue.claims.find(({ claim }) => claim.userId === userId && claim.marketId === marketId)?.claim;
  /** Approving these on their own would publish something from a person nobody has confirmed yet. */
  const heldByClaim = (claim: { id: string } | undefined): Refusal | null =>
    claim ? { status: 409, reason: 'This goes with a claim that is still waiting. Decide the claim first.' } : null;

  // The listing as published now, organizer edits included: what a change is compared with.
  const changedIds = [...new Set(queue.changes.map(({ change }) => change.marketId))];
  const removalIds = queue.botRequests.flatMap((row) => {
    const ids = (row.details as { photo_ids?: unknown } | null)?.photo_ids;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id)) : [];
  });
  const [published, legacyMarkets, removalPhotos] = await Promise.all([
    Promise.all(
      changedIds.map(async (id) => {
        const base = queue.markets.get(id);
        return [id, base ? await getPublishedMarket(base.slug) : null] as const;
      }),
    ).then((pairs) => new Map(pairs)),
    getMarketsByIds(queue.legacyClaims.flatMap((row) => row.marketId ?? [])).then((markets) => new Map(markets.map((market) => [market.id, market]))),
    removalIds.length
      ? getDb().select({ id: marketPhotos.id, url: marketPhotos.blobUrl, marketId: marketPhotos.marketId }).from(marketPhotos).where(inArray(marketPhotos.id, removalIds))
      : [],
  ]);

  const claims = queue.claims.map(({ claim, user }) => {
    const market = queue.markets.get(claim.marketId);
    const changeIds = queue.changes.filter(({ change }) => claimFor(change.userId, change.marketId) === claim).map(({ change }) => change.id);
    const photoIds = queue.photos.filter((photo) => claimFor(photo.uploadedBy, photo.marketId) === claim).map((photo) => photo.id);
    const work = [...changeIds, ...photoIds].sort().join();
    return entry('claim', queueItemId(claim.id, work), claim.createdAt, `/admin/claims/${claim.id}`, {
      market: marketJson(market),
      submitted_by: { name: user.name || null, email: user.email },
      detail: {
        role: claim.role,
        phone: claim.phone,
        message: claim.message,
        evidence_url: claim.evidenceUrl,
        email_check: market ? emailDomainHint(user.email, market) : null,
        // Decided together with the claim: approving it publishes these.
        change_ids: changeIds,
        photo_ids: photoIds,
      },
    });
  });

  const changes = queue.changes.map(({ change, user }) => {
    const market = published.get(change.marketId) ?? null;
    const proposed = listingEditsSchema.safeParse(change.changes);
    const sections = proposed.success ? changedSections(proposed.data) : [];
    const claim = claimFor(change.userId, change.marketId);
    return entry(
      'change',
      change.id,
      change.createdAt,
      `/admin/changes/${change.id}`,
      {
        market: marketJson(market),
        submitted_by: { name: user.name || null, email: user.email },
        detail: {
          sections,
          diff: proposed.success ? diffSections(market ? listingEditsFromMarket(market) : {}, proposed.data, sections) : [],
          with_claim_id: claim?.id ?? null,
        },
      },
      {
        refusal: !market
          ? { status: 409, reason: 'That market is no longer in the dataset, so this update can only be denied.' }
          : !proposed.success
            ? { status: 409, reason: 'This update no longer fits the listing form, so it can only be denied.' }
            : heldByClaim(claim),
      },
    );
  });

  const photos = queue.photos.map((photo) => {
    const uploader = queue.photoUploaders.get(photo.id);
    const claim = claimFor(photo.uploadedBy, photo.marketId);
    return entry(
      'photo',
      photo.id,
      photo.createdAt,
      '/admin/review#photos',
      {
        market: marketJson(queue.markets.get(photo.marketId)),
        submitted_by: uploader?.email ? { name: uploader.name || null, email: uploader.email } : null,
        detail: {
          url: photo.blobUrl,
          width: photo.width,
          height: photo.height,
          alt: photo.alt,
          caption: photo.caption,
          with_claim_id: claim?.id ?? null,
        },
      },
      { refusal: heldByClaim(claim) },
    );
  });

  const botRequests = queue.botRequests.map((row) => {
    const { title, detail } = describeBotAction(row);
    const details = (row.details ?? {}) as Record<string, unknown>;
    const photoIds = Array.isArray(details.photo_ids) ? details.photo_ids : [];
    return entry(
      'bot_request',
      row.id,
      row.createdAt,
      '/admin/review#bot',
      {
        market: marketJson(queue.markets.get(row.marketId)),
        submitted_by: { name: row.actor, email: row.operatorEmail },
        detail: {
          action: row.action,
          title,
          summary: detail,
          note: row.note,
          request: details,
          photos: removalPhotos.filter((photo) => photo.marketId === row.marketId && photoIds.includes(photo.id)).map(({ id, url }) => ({ id, url })),
        },
      },
      {
        refusal: ADMIN_ONLY_REQUESTS.includes(row.action)
          ? { status: 403, reason: 'Removing, closing or merging a listing needs an admin. It can only be denied here.' }
          : null,
      },
    );
  });

  const legacy = queue.legacyClaims.map((row) =>
    entry(
      'legacy_claim',
      row.id,
      row.createdAt,
      '/admin/review#older',
      {
        market: marketJson(row.marketId ? legacyMarkets.get(row.marketId) : null),
        submitted_by: { name: text(row.payload, 'name'), email: row.email },
        detail: { message: text(row.payload, 'message'), source: text(row.payload, 'source'), market_slug: text(row.payload, 'market_slug') },
      },
      { canDeny: false },
    ),
  );

  return [...claims, ...changes, ...photos, ...botRequests, ...legacy];
}

function profileJson(profile: VendorProfile) {
  return {
    name: profile.name,
    categories: profile.products,
    items: profile.items,
    description: profile.description ?? null,
    website: profile.website ?? null,
    social_profiles: profile.social_profiles,
    phone: profile.phone ?? null,
    public_email: profile.email ?? null,
    location: profile.location ?? null,
    photo_urls: profile.photos.map((photo) => photo.url),
  };
}

async function vendorEntries(): Promise<QueueEntry[]> {
  const queue = await vendorReviewQueue();
  const details = await vendorQueueDetails(queue);

  const profiles = queue.profiles.flatMap((row) => {
    const more = details.profiles.get(row.id);
    if (!more?.submittedAt) return [];
    const submittedAt = more.submittedAt.toISOString();
    return entry(
      'vendor_profile',
      queueItemId(row.id, submittedAt),
      more.submittedAt,
      `/admin/vendors/${row.id}`,
      {
        vendor: { id: row.id, name: row.name, email: row.email },
        submitted_by: { name: more.accountName || null, email: row.email },
        detail: {
          first_time: row.firstTime,
          ...(more.requestedListingSlug ? { requested_listing: absoluteUrl(`/vendors/${more.requestedListingSlug}`) } : {}),
          ...profileJson(more.proposed),
          markets: more.markets.map(marketJson),
          // Against the profile that is live now; a new vendor has none.
          diff: more.live ? VENDOR_PROFILE_FIELDS.flatMap((field) => diffValues(more.live?.[field], more.proposed[field], field)) : [],
        },
      },
      { target: { reviewedSubmittedAt: submittedAt } },
    );
  });

  const applications = queue.applications.flatMap((row) => {
    const more = details.applications.get(row.id);
    if (!more) return [];
    const { view } = more;
    return entry(
      'vendor_application',
      row.id,
      row.createdAt,
      `/admin/vendors/${row.vendorId}#app-${row.id}`,
      {
        market: marketJson(row.market),
        vendor: { id: row.vendorId, name: row.vendorName, email: more.email },
        submitted_by: { name: more.accountName || null, email: more.email },
        detail: {
          vendor_url: absoluteUrl(`/vendors/${more.slug}`),
          season: view.season ? { name: view.season.name, status: view.season.status } : null,
          category: view.category,
          days: view.days,
          stall_note: view.stallNote,
          message: view.message,
          answers: view.answers.map(({ question, value }) => ({ question: question.label, answer: value })),
          documents: view.checklist.map(({ item, submission }) => ({ name: item.label, required: item.required, status: submission?.status ?? 'missing' })),
        },
      },
      {
        target: { vendorId: row.vendorId },
        refusal: view.past ? { status: 409, reason: 'That season has ended, so this can no longer be decided.' } : null,
        canDeny: !view.past,
      },
    );
  });

  const documents = details.documents.map((row) =>
    entry(
      'vendor_document',
      // The vendor can swap the file, or correct its details, on the same row.
      queueItemId(row.id, [row.document.id, row.document.label, row.document.expiresOn].join('|')),
      row.createdAt,
      `/admin/vendors/${row.vendor.id}#app-${row.applicationId}`,
      {
        market: marketJson(row.market),
        vendor: { id: row.vendor.id, name: row.vendor.name, email: row.vendor.email },
        submitted_by: { name: row.vendor.accountName || null, email: row.vendor.email },
        detail: {
          application_id: row.applicationId,
          requirement: row.requirement,
          label: row.document.label,
          content_type: row.document.contentType,
          size_bytes: row.document.size,
          expires_on: row.document.expiresOn,
          expired: row.document.expired,
        },
      },
      { target: { vendorId: row.vendor.id } },
    ),
  );

  return [...profiles, ...applications, ...documents];
}

/** `GET /api/bot/review-queue`: everything waiting, oldest first within each kind. */
export async function botReviewQueue(now = new Date()) {
  const items = (await Promise.all([operatorEntries(), vendorEntries()])).flat().map((row) => row.item);
  const counts = Object.fromEntries(REVIEW_KINDS.map((kind) => [kind, items.filter((item) => item.kind === kind).length])) as Record<ReviewKind, number>;
  return { ok: true as const, generated_at: now.toISOString(), total: items.length, counts, items };
}

/* ------------------------------------------------------------------ *
 * Deciding
 * ------------------------------------------------------------------ */

export interface ItemState {
  status: string;
  decided_at: string | null;
  /** An account id, `ops-bot`, or null where the table does not record it (photos, older claims). */
  decided_by: string | null;
  note: string | null;
}

/** Where an item stands now, or null when there is no such item. */
async function itemState(kind: ReviewKind, id: string): Promise<ItemState | 'organizer' | null> {
  const db = getDb();
  const state = (row: { status: string; at: Date | null; by?: string | null; note?: string | null } | undefined): ItemState | null =>
    row ? { status: row.status, decided_at: row.at?.toISOString() ?? null, decided_by: row.by ?? null, note: row.note ?? null } : null;
  switch (kind) {
    case 'claim': {
      const t = marketClaims;
      return state((await db.select({ status: t.status, at: t.reviewedAt, by: t.reviewedBy, note: t.reviewNote }).from(t).where(eq(t.id, id)))[0]);
    }
    case 'change': {
      const t = marketChangeRequests;
      return state((await db.select({ status: t.status, at: t.reviewedAt, by: t.reviewedBy, note: t.reviewNote }).from(t).where(eq(t.id, id)))[0]);
    }
    case 'photo': {
      const t = marketPhotos;
      return state((await db.select({ status: t.status, at: t.reviewedAt }).from(t).where(eq(t.id, id)))[0]);
    }
    case 'bot_request': {
      const t = botActions;
      const row = state((await db.select({ status: t.status, at: t.reviewedAt, by: t.reviewedBy, note: t.reviewNote }).from(t).where(eq(t.id, id)))[0]);
      // `applied` rows are the log of what bots published, never a request.
      return row?.status === 'applied' ? null : row;
    }
    case 'legacy_claim': {
      const t = submissions;
      return state((await db.select({ status: t.status, at: t.reviewedAt, note: t.reviewNote }).from(t).where(and(eq(t.id, id), eq(t.type, 'claim'))))[0]);
    }
    case 'vendor_profile': {
      const t = vendors;
      if ((await db.select({ private: t.marketOnly }).from(t).where(eq(t.id, id)))[0]?.private) return null;
      return state((await db.select({ status: t.status, at: t.reviewedAt, by: t.reviewedBy, note: t.reviewNote }).from(t).where(eq(t.id, id)))[0]);
    }
    case 'vendor_application': {
      const t = vendorApplications;
      const [app] = await db.select({ market: t.marketId }).from(t).where(eq(t.id, id));
      if (!app) return null;
      if (await organizerIntake(app.market)) return 'organizer';
      return state((await db.select({ status: t.status, at: t.decidedAt, by: t.decidedBy, note: t.decisionNote }).from(t).where(eq(t.id, id)))[0]);
    }
    case 'vendor_document': {
      const t = vendorDocumentSubmissions;
      const [app] = await db.select({ market: vendorApplications.marketId }).from(t)
        .innerJoin(vendorApplications, eq(t.applicationId, vendorApplications.id)).where(eq(t.id, id));
      if (!app) return null;
      if (await organizerIntake(app.market)) return 'organizer';
      return state((await db.select({ status: t.status, at: t.decidedAt, by: t.decidedBy, note: t.note }).from(t).where(eq(t.id, id)))[0]);
    }
  }
}

export type BotDecisionResult =
  | { ok: true; message: string | null; item: { id: string; kind: ReviewKind } & ItemState; audit_id: string | null }
  | { ok: false; status: 403 | 404 | 409; error: string; item?: { id: string; kind: ReviewKind } & ItemState };

/** One row in `bot_actions` per decision. The decision already happened, so a failure here is only logged. */
async function recordDecision(item: ReviewItem, input: { approve: boolean; note?: string }, after: ItemState): Promise<string | null> {
  try {
    const [row] = await getDb()
      .insert(botActions)
      .values({
        action: 'review_decision',
        // A vendor profile, or an old claim that named no market, belongs to none.
        marketId: item.market?.id ?? '',
        actor: OPS_BOT.id,
        note: input.note || (input.approve ? 'Approved without a note.' : 'Denied without a note.'),
        operatorEmail: item.submitted_by?.email ?? null,
        details: {
          kind: item.kind,
          item_id: rowIdOf(item.id),
          approve: input.approve,
          status: after.status,
          ...(item.market ? { market_slug: item.market.slug, market_name: item.market.name } : {}),
          ...(item.vendor ? { vendor_id: item.vendor.id, vendor_name: item.vendor.name } : {}),
          // What was decided, as the bot saw it.
          shown: item.detail,
        },
        status: 'applied',
      })
      .returning({ id: botActions.id });
    return row.id;
  } catch (error) {
    console.error('Ops bot decision not logged:', error);
    return null;
  }
}

function decisionFor(row: QueueEntry, id: string, input: { approve: boolean; note?: string }): ReviewDecision {
  const { kind } = row.item;
  switch (kind) {
    case 'vendor_profile':
      return { kind, id, ...input, reviewedSubmittedAt: row.target.reviewedSubmittedAt ?? '' };
    case 'vendor_application':
    case 'vendor_document':
      return { kind, id, ...input, vendorId: row.target.vendorId ?? '' };
    default:
      return { kind, id, ...input };
  }
}

/** `POST /api/bot/review/decide`: one decision, as the ops bot. */
export async function decideForBot(input: { kind: ReviewKind; id: string; approve: boolean; note?: string }): Promise<BotDecisionResult> {
  const { kind, approve, note } = input;
  const id = rowIdOf(input.id);
  const before = await itemState(kind, id);
  const restricted = { ok: false, status: 403, error: 'Only the market organizer can review this item.' } as const;
  if (before === 'organizer') return restricted;
  if (!before) return { ok: false, status: 404, error: 'Nothing in the review queue has that kind and id.' };
  const current = (state: ItemState) => ({ id: input.id, kind, ...state });
  if (before.status !== 'pending') return { ok: false, status: 409, error: 'This was already decided.', item: current(before) };

  const rows = kind.startsWith('vendor_') ? await vendorEntries() : await operatorEntries();
  const row = rows.find(({ item }) => item.kind === kind && rowIdOf(item.id) === id);
  if (!row) {
    return { ok: false, status: 403, error: "This is not in the admin's queue: the market's own organizer decides it, or it is on hold.", item: current(before) };
  }
  if (row.item.id !== input.id) {
    return { ok: false, status: 409, error: 'This changed since you read the queue. Read it again and decide on the new version.', item: current(before) };
  }
  if (approve && row.refusal) return { ok: false, status: row.refusal.status, error: row.refusal.reason, item: current(before) };

  const result = await decideReviewItem(OPS_BOT, decisionFor(row, id, { approve, note }));
  const after = (await itemState(kind, id)) ?? before;
  if (after === 'organizer') return restricted;
  if (!result.ok) return { ok: false, status: 409, error: result.error, item: current(after) };
  const decided = { ...after, decided_by: OPS_BOT.id };
  const auditId = await recordDecision(row.item, { approve, note }, decided);
  return { ok: true, message: result.message ?? null, item: current(decided), audit_id: auditId };
}
