/**
 * Roster import: an organizer brings the vendors they already have (from a
 * spreadsheet or another tool) by inviting each one to join the market here.
 *
 * - The organizer's rows become `market_vendor_invites` and one email each,
 *   with a personal link. No account and no vendor row is made for anyone
 *   until they open that link, sign in and accept.
 * - Accepting sets up the vendor (their details already filled in) and opens
 *   an application at the market, flagged as invited by the market. Vendor
 *   profiles are still reviewed by an admin like any other.
 * - The organizer sees who accepted, can send one reminder, and approves the
 *   returning vendors that are ready in one tap.
 *
 * Limits: `MAX_ROSTER_ROWS` per import, `MAX_ROSTER_INVITES` per market and
 * `MAX_ROSTER_EMAILS_PER_DAY` emails per market per day. Parsing and row
 * validation are in ./rosterImport.ts.
 */
import 'server-only';
import { applySeason, ensureCurrentSeason, seasonOf, seasonsFor } from './seasonsData';
import { createHash, randomBytes } from 'node:crypto';
import { and, count, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import type { FarmerMarket } from '@/app/api/markets/data';
import { getMarketsByIds, type ActionResult, type SessionUser } from './organizer';
import { adminEmails, sendOrganizerEmail } from './organizerEmails';
import { canReviewApplications } from './applicationAccess';
import { notifyMarketTeam } from './notify';
import { rosterInviteEmail } from './teamEmails';
import { absoluteUrl } from './site';
import { PRODUCT_CODES } from './listingEdits';
import { rosterRowsSchema, type ProductCode } from './rosterImport';
import { vendorStartSchema } from './vendorProfile';
import { applicationFormFor, decideApplication, getChecklist, getVendorForUser, inVendorPreview, startVendor, submitApplication } from './vendors';

const { user: userTable, vendors, vendorApplications, marketVendorInvites } = dbSchema;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Invitations one market may hold in all. */
export const MAX_ROSTER_INVITES = 600;
/** Invitation emails one market may send in a day, reminders included. */
export const MAX_ROSTER_EMAILS_PER_DAY = 300;
/** The first email and one reminder. */
export const MAX_ROSTER_SENDS = 2;
/** The note the market sees on an application that came from its own invitation. */
export const ROSTER_APPLICATION_NOTE = 'Returning vendor, invited by the market from its own vendor list.';

const NOT_ALLOWED: { ok: false; error: string } = { ok: false, error: 'Only an owner or manager of this market can do this.' };

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function newToken(): string {
  // Lowercase hex: the site lowercases every path (src/proxy.ts), so a token must survive that.
  return randomBytes(24).toString('hex');
}

function inviteUrl(token: string): string {
  return absoluteUrl(`/invite/${token}`);
}

/** Runs `task` over `items`, a few at a time, so a big import does not send 150 emails at once. */
async function inBatches<T>(items: readonly T[], size: number, task: (item: T) => Promise<void>): Promise<void> {
  for (let start = 0; start < items.length; start += size) {
    await Promise.all(items.slice(start, start + size).map(task));
  }
}

async function emailsSentToday(marketId: string): Promise<number> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [row] = await getDb()
    .select({ n: sql<number>`coalesce(sum(${marketVendorInvites.sendCount}), 0)` })
    .from(marketVendorInvites)
    .where(and(eq(marketVendorInvites.marketId, marketId), gt(marketVendorInvites.lastSentAt, since)));
  return Number(row?.n ?? 0);
}

export interface RosterImportResult {
  ok: true;
  message: string;
  sent: number;
  /** Addresses left out, with the reason. */
  skipped: { email: string; reason: string }[];
}

/** Step three of the import: the confirmed rows become invitations and emails. */
export async function importRoster(user: SessionUser, market: FarmerMarket, input: unknown): Promise<RosterImportResult | { ok: false; error: string }> {
  if (!(await canReviewApplications(user, market.id))) return NOT_ALLOWED;
  const parsed = rosterRowsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'That list could not be read.' };
  const db = getDb();
  const admins = new Set(adminEmails());
  const skipped: { email: string; reason: string }[] = [];
  const unique = new Map<string, (typeof parsed.data)[number]>();
  for (const row of parsed.data) {
    if (admins.has(row.email)) skipped.push({ email: row.email, reason: 'Farmer Markets staff address' });
    else if (!unique.has(row.email)) unique.set(row.email, row);
  }
  const emails = [...unique.keys()];
  if (emails.length === 0) return { ok: false, error: 'There is nobody left to invite in that list.' };

  const [existing, [held], today, listed] = await Promise.all([
    db
      .select({ email: marketVendorInvites.email })
      .from(marketVendorInvites)
      .where(and(eq(marketVendorInvites.marketId, market.id), inArray(marketVendorInvites.email, emails))),
    db.select({ n: count() }).from(marketVendorInvites).where(eq(marketVendorInvites.marketId, market.id)),
    emailsSentToday(market.id),
    // Vendors already on the market's list (or waiting on it) need no invitation.
    db
      .select({ email: userTable.email })
      .from(vendorApplications)
      .innerJoin(vendors, eq(vendors.id, vendorApplications.vendorId))
      .innerJoin(userTable, eq(userTable.id, vendors.userId))
      .where(
        and(eq(vendorApplications.marketId, market.id), inArray(vendorApplications.status, ['pending', 'approved']), inArray(userTable.email, emails)),
      ),
  ]);
  for (const { email } of existing) {
    unique.delete(email);
    skipped.push({ email, reason: 'Already invited' });
  }
  for (const { email } of listed) {
    if (unique.delete(email)) skipped.push({ email, reason: 'Already a vendor here' });
  }
  const fresh = [...unique.values()];
  if (fresh.length === 0) return { ok: true, message: 'Everyone in that list was already invited.', sent: 0, skipped };
  if ((held?.n ?? 0) + fresh.length > MAX_ROSTER_INVITES) {
    return { ok: false, error: `A market can invite up to ${MAX_ROSTER_INVITES} vendors this way. You have room for ${Math.max(0, MAX_ROSTER_INVITES - (held?.n ?? 0))} more.` };
  }
  if (today + fresh.length > MAX_ROSTER_EMAILS_PER_DAY) {
    return { ok: false, error: `You can send ${MAX_ROSTER_EMAILS_PER_DAY} invitations a day and have ${Math.max(0, MAX_ROSTER_EMAILS_PER_DAY - today)} left today. Import the rest tomorrow.` };
  }

  const target = applySeason(await seasonsFor(market.id));
  if (!target || !(await getChecklist(market.id)).settings.accepting) {
    return { ok: false, error: 'Open applications before inviting vendors.' };
  }
  const seasonId = target.id ?? (await ensureCurrentSeason(market.id, user.id)).id;
  const tokens = new Map(fresh.map((row) => [row.email, newToken()]));
  const inserted = await db
    .insert(marketVendorInvites)
    .values(
      fresh.map((row) => ({
        marketId: market.id,
        seasonId,
        email: row.email,
        businessName: row.name,
        products: row.products,
        details: row.details,
        tokenHash: hashToken(tokens.get(row.email)!),
        invitedBy: user.id,
      })),
    )
    // Two people importing the same list at once: the second one adds nothing.
    .onConflictDoNothing()
    .returning({ id: marketVendorInvites.id, email: marketVendorInvites.email });

  const delivered: string[] = [];
  await inBatches(inserted, 5, async (invite) => {
    const sent = await sendOrganizerEmail(
      invite.email,
      rosterInviteEmail({ marketName: market.name, inviterEmail: user.email, inviteUrl: inviteUrl(tokens.get(invite.email)!) }),
      user.email,
    );
    if (sent) delivered.push(invite.id);
  });
  if (delivered.length) {
    await db.update(marketVendorInvites).set({ sendCount: 1, lastSentAt: new Date() }).where(inArray(marketVendorInvites.id, delivered));
  }
  const failed = inserted.length - delivered.length;
  return {
    ok: true,
    sent: delivered.length,
    skipped,
    message:
      `${delivered.length} ${delivered.length === 1 ? 'invitation' : 'invitations'} sent.` +
      (failed ? ` ${failed} could not be sent; use Send on those rows to try again.` : ''),
  };
}

/** Where one invited vendor stands, in the organizer's words. */
export type RosterState =
  /** Emailed, no answer yet. */
  | 'invited'
  /** The email did not go out. */
  | 'unsent'
  /** Accepted; Farmer Markets is still checking their profile. */
  | 'checking'
  /** Accepted and ready for the market to approve. */
  | 'ready'
  /** On the market's vendor list. */
  | 'approved'
  /** Accepted, then the application was turned down or withdrawn. */
  | 'closed';

export interface RosterInviteView {
  id: string;
  email: string;
  name: string;
  products: ProductCode[];
  state: RosterState;
  sentAt: Date | null;
  acceptedAt: Date | null;
  canResend: boolean;
  applicationId: string | null;
}

export interface MarketRoster {
  invites: RosterInviteView[];
  counts: Record<RosterState, number>;
  /** False when the market closed applications: accepting an invitation cannot open one. */
  accepting: boolean;
  emailsLeftToday: number;
}

function productsOf(value: unknown): ProductCode[] {
  const known = new Set<string>(PRODUCT_CODES);
  return Array.isArray(value) ? value.filter((code): code is ProductCode => typeof code === 'string' && known.has(code)) : [];
}

export async function marketRoster(user: SessionUser, market: FarmerMarket): Promise<MarketRoster | null> {
  if (!(await canReviewApplications(user, market.id))) return null;
  const db = getDb();
  const [rows, checklist, today] = await Promise.all([
    db
      .select({
        invite: marketVendorInvites,
        applicationStatus: vendorApplications.status,
        vendorName: vendors.name,
        vendorLive: sql<boolean>`(${vendors.profile} is not null or ${vendorApplications.business} is not null) and ${vendors.suspendedAt} is null`,
      })
      .from(marketVendorInvites)
      .leftJoin(vendorApplications, eq(vendorApplications.id, marketVendorInvites.applicationId))
      .leftJoin(vendors, eq(vendors.id, marketVendorInvites.vendorId))
      .where(and(eq(marketVendorInvites.marketId, market.id), inArray(marketVendorInvites.status, ['invited', 'accepted'])))
      .orderBy(desc(marketVendorInvites.createdAt)),
    getChecklist(market.id),
    emailsSentToday(market.id),
  ]);
  const counts: Record<RosterState, number> = { invited: 0, unsent: 0, checking: 0, ready: 0, approved: 0, closed: 0 };
  const invites = rows.map(({ invite, applicationStatus, vendorName, vendorLive }): RosterInviteView => {
    const state: RosterState =
      invite.status === 'invited'
        ? invite.sendCount === 0
          ? 'unsent'
          : 'invited'
        : applicationStatus === 'approved'
          ? 'approved'
          : applicationStatus === 'pending'
            ? vendorLive
              ? 'ready'
              : 'checking'
            : applicationStatus
              ? 'closed'
              : 'checking';
    counts[state] += 1;
    return {
      id: invite.id,
      email: invite.email,
      name: vendorName || invite.businessName,
      products: productsOf(invite.products),
      state,
      sentAt: invite.lastSentAt,
      acceptedAt: invite.acceptedAt,
      canResend: invite.status === 'invited' && invite.sendCount < MAX_ROSTER_SENDS,
      applicationId: invite.applicationId,
    };
  });
  return { invites, counts, accepting: checklist.settings.accepting, emailsLeftToday: Math.max(0, MAX_ROSTER_EMAILS_PER_DAY - today) };
}

/** One reminder per invitation (or the first send, when it failed). The old link stops working. */
export async function resendRosterInvite(user: SessionUser, market: FarmerMarket, inviteId: string): Promise<ActionResult> {
  if (!UUID.test(inviteId)) return { ok: false, error: 'Unknown invitation.' };
  if (!(await canReviewApplications(user, market.id))) return NOT_ALLOWED;
  if ((await emailsSentToday(market.id)) >= MAX_ROSTER_EMAILS_PER_DAY) return { ok: false, error: 'You have sent all of today’s invitations. Try again tomorrow.' };
  const token = newToken();
  const [invite] = await getDb()
    .update(marketVendorInvites)
    .set({ tokenHash: hashToken(token), sendCount: sql`${marketVendorInvites.sendCount} + 1`, lastSentAt: new Date() })
    .where(
      and(
        eq(marketVendorInvites.id, inviteId),
        eq(marketVendorInvites.marketId, market.id),
        eq(marketVendorInvites.status, 'invited'),
        sql`${marketVendorInvites.sendCount} < ${MAX_ROSTER_SENDS}`,
      ),
    )
    .returning({ email: marketVendorInvites.email });
  if (!invite) return { ok: false, error: 'This invitation was already sent twice, or they have answered it.' };
  const sent = await sendOrganizerEmail(
    invite.email,
    rosterInviteEmail({ marketName: market.name, inviterEmail: user.email, inviteUrl: inviteUrl(token) }),
    user.email,
  );
  return sent ? { ok: true, message: `Sent again to ${invite.email}.` } : { ok: false, error: 'The email could not be sent. Try again in a moment.' };
}

/** Take back an invitation nobody answered. The emailed link stops working. */
export async function cancelRosterInvite(user: SessionUser, market: FarmerMarket, inviteId: string): Promise<ActionResult> {
  if (!UUID.test(inviteId)) return { ok: false, error: 'Unknown invitation.' };
  if (!(await canReviewApplications(user, market.id))) return NOT_ALLOWED;
  const [invite] = await getDb()
    .delete(marketVendorInvites)
    .where(and(eq(marketVendorInvites.id, inviteId), eq(marketVendorInvites.marketId, market.id), eq(marketVendorInvites.status, 'invited')))
    .returning({ id: marketVendorInvites.id });
  return invite ? { ok: true, message: 'Invitation removed.' } : { ok: false, error: 'They already answered this invitation.' };
}

/** Approve every invited vendor who accepted and whose profile is live. */
export async function approveReturningVendors(user: SessionUser, market: FarmerMarket): Promise<ActionResult & { approved?: number }> {
  const roster = await marketRoster(user, market);
  if (!roster) return NOT_ALLOWED;
  const ready = roster.invites.filter((invite) => invite.state === 'ready' && invite.applicationId);
  if (ready.length === 0) return { ok: false, error: 'Nobody is waiting for your approval right now.' };
  let approved = 0;
  // One at a time: each approval emails the vendor and refreshes the market page.
  for (const invite of ready) {
    const result = await decideApplication(user, invite.applicationId!, true, undefined, market.id);
    if (result.ok) approved += 1;
  }
  return approved
    ? { ok: true, approved, message: `${approved} ${approved === 1 ? 'vendor' : 'vendors'} approved for this market.` }
    : { ok: false, error: 'Those applications changed while you were looking. Reload the page.' };
}

/* ------------------------------------------------------------------ *
 * The vendor's side: the emailed link
 * ------------------------------------------------------------------ */

export interface RosterInviteForVendor {
  market: FarmerMarket;
  businessName: string;
  products: ProductCode[];
  status: 'invited' | 'accepted';
}

/** The invitation behind an emailed link, or null when the link is wrong, old or cancelled. */
export async function rosterInviteByToken(token: string): Promise<RosterInviteForVendor | null> {
  if (!/^[a-f0-9]{48}$/.test(token)) return null;
  const [invite] = await getDb().select().from(marketVendorInvites).where(eq(marketVendorInvites.tokenHash, hashToken(token))).limit(1);
  if (!invite || (invite.status !== 'invited' && invite.status !== 'accepted')) return null;
  const [market] = await getMarketsByIds([invite.marketId]);
  if (!market) return null;
  return { market, businessName: invite.businessName, products: productsOf(invite.products), status: invite.status };
}

/**
 * The vendor accepts. This is the first moment anything is created for them:
 * a vendor profile sent for review (unless they already have one) and an
 * application at the market. The signed-in account is whoever opened the
 * emailed link and proved an email with a sign-in code.
 */
export async function acceptRosterInvite(
  user: SessionUser,
  token: string,
  input: unknown,
): Promise<{ ok: true; message: string; next: string } | { ok: false; error: string; fieldErrors?: { path: string; message: string }[] }> {
  if (!user.emailVerified) return { ok: false, error: 'Confirm your email first.' };
  if (await inVendorPreview(user)) return { ok: false, error: 'Exit preview before accepting an invitation.' };
  if (!/^[a-f0-9]{48}$/.test(token)) return { ok: false, error: 'This link is not valid.' };
  const db = getDb();
  const tokenHash = hashToken(token);
  const [invite] = await db.select().from(marketVendorInvites).where(eq(marketVendorInvites.tokenHash, tokenHash)).limit(1);
  if (!invite || invite.status === 'cancelled') return { ok: false, error: 'This invitation is no longer open. Ask the market to send a new one.' };
  const [market] = await getMarketsByIds([invite.marketId]);
  if (!market) return { ok: false, error: 'This market is no longer in the directory.' };
  const seasons = await seasonsFor(market.id);
  const target = invite.seasonId ? seasonOf(seasons, invite.seasonId) : applySeason(seasons);
  if (!target || target.status === 'past' || target.privateDraft || (invite.status !== 'accepted' &&
    (target.window !== 'open' || !(await getChecklist(market.id)).settings.accepting))) {
    return { ok: false, error: 'The season for this invitation is closed. Ask the market for a current link.' };
  }
  const next = `/vendor/markets/apply?market=${encodeURIComponent(market.slug)}${target?.id ? `&season=${target.id}` : ''}`;
  if (invite.status === 'accepted') {
    return invite.acceptedUserId === user.id
      ? { ok: true, message: 'You already accepted this invitation.', next }
      : { ok: false, error: 'This invitation was already accepted from another account.' };
  }

  let vendor = await getVendorForUser(user.id);
  if (!vendor || (vendor.status === 'draft' && !vendor.profile)) {
    // New here: their name and what they sell, as the market had them, go to review.
    const start = vendorStartSchema.safeParse({ ...(typeof input === 'object' && input ? input : {}), markets: [] });
    if (!start.success) {
      return {
        ok: false,
        error: 'Add your business name and what you sell.',
        fieldErrors: start.error.issues.map((issue) => ({ path: String(issue.path[0] ?? ''), message: issue.message })),
      };
    }
    const started = await startVendor(user, { ...start.data, applicationMarket: market.slug });
    if (!started.ok) return { ok: false, error: started.error, fieldErrors: started.fieldErrors };
    [vendor] = await db.select().from(vendors).where(eq(vendors.userId, user.id)).limit(1);
  }
  if (!vendor) return { ok: false, error: 'We could not set up your vendor page. Try again in a moment.' };

  // Resolve the same season as the application screen. A past or withdrawn
  // application must not count as a current spot on the roster.
  const form = await applicationFormFor(user, market, target?.id);
  const existing = form.application;
  let applicationId = existing?.id ?? null;
  if (!existing || existing.status === 'denied' || existing.status === 'withdrawn') {
    const applied = await submitApplication(user, market, {
      days: existing?.days ?? [],
      message: existing?.message ?? ROSTER_APPLICATION_NOTE,
      stall_note: existing?.stallNote ?? undefined,
      season_id: form.season.id,
    });
    applicationId = applied.ok ? applied.applicationId ?? null : null;
  }

  const [accepted] = await db
    .update(marketVendorInvites)
    .set({ status: 'accepted', acceptedAt: new Date(), acceptedUserId: user.id, vendorId: vendor.id, applicationId })
    .where(and(eq(marketVendorInvites.id, invite.id), eq(marketVendorInvites.status, 'invited')))
    .returning({ id: marketVendorInvites.id });
  if (accepted) {
    await notifyMarketTeam(market.id, {
      kind: 'vendor_invite_accepted',
      title: `${vendor.name || invite.businessName || 'A vendor'} accepted your invitation`,
      body: !applicationId ? 'Waiting for the application.' : 'Ready for you to approve.',
      href: `/dashboard/markets/${market.slug}/roster`,
    });
  }
  if (!applicationId) return { ok: true, message: 'Invitation accepted. Finish your application.', next };
  return {
    ok: true,
    message: 'The organizer will review your application.',
    next,
  };
}
