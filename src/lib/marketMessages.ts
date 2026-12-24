/**
 * Organizer messages to vendors: a market's organizer writes once and it
 * goes to a group of the vendors who applied to that market.
 *
 * Guard rails, because this lets third parties send mail from the site's
 * own domain:
 * - Only someone who manages the market (or an admin) can send, and only to
 *   vendors with an approved or waiting application at that same market.
 *   Recipients are worked out here from the audience, never taken from the
 *   form, so a hand-picked id from another market is simply dropped.
 * - Each market has a daily cap on messages and on vendors addressed
 *   (src/lib/messageRules.ts), and cannot repeat a message within minutes.
 * - A vendor can turn off email from one market. That is honored for every
 *   message, urgent ones included: the organizer writes free text, so the
 *   site cannot vouch that a message is a service notice and not promotion.
 *   The vendor still sees every message in their dashboard.
 * - A spam complaint turns that market's email off for that vendor.
 * - Messages are plain text. No attachments, no HTML.
 * - An admin sees everything sent and can pause a market's sending.
 *
 * The neon-http driver has no interactive transactions, so a send is a
 * claim first (the message row), then a check against earlier rows.
 */
import 'server-only';
import { approvedSeasonDates } from './seasonOffer';
import { randomBytes } from 'node:crypto';
import { and, count, desc, eq, gt, inArray, isNull, lt, ne, or } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import type { FarmerMarket } from '@/app/api/markets/data';
import { isAdmin, type SessionUser } from './organizer';
import { PREVIEW_ERROR, deskVendor, inVendorPreview, marketVendorDesk } from './vendors';
import { messageChannel } from './messageChannels';
import { marketMessageEmail, marketUnsubscribeLink } from './messageEmails';
import {
  DAILY_MESSAGE_CAP,
  DAY_MS,
  audienceFacets,
  audienceLabel,
  audienceMembers,
  cleanMessage,
  deliveryCounts,
  findStarter,
  messageSnippet,
  nextDeliveryStatus,
  parseAudience,
  readDeliveryStatus,
  senderName,
  sendingLimit,
  type DeliveryCounts,
  type DeliveryEvent,
  type DeliveryStatus,
  type MessageCandidate,
  type MessageIssue,
} from './messageRules';

const { user: userTable, vendors, vendorApplications, marketMessages, marketMessageRecipients, marketMessageOptOuts, marketMessageSettings } = dbSchema;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOKEN = /^[A-Za-z0-9_-]{20,100}$/;

export type MessageActionResult = { ok: true; message?: string; id?: string } | { ok: false; error: string; fieldErrors?: MessageIssue[] };

/* ------------------------------------------------------------------ *
 * The organizer's side
 * ------------------------------------------------------------------ */

export interface MessageSummary {
  id: string;
  marketId: string;
  marketName: string;
  subject: string;
  snippet: string;
  audienceLabel: string;
  createdAt: Date;
  counts: DeliveryCounts;
}

export interface MessageDesk {
  /** Every vendor this market can message, by name. */
  candidates: MessageCandidate[];
  groups: { approved: number; pending: number; paperwork: number };
  facets: ReturnType<typeof audienceFacets>;
  /** Set while an admin has paused this market's sending. */
  paused: { reason: string | null } | null;
  sentToday: number;
  dailyCap: number;
  /** Where replies go: the signed-in organizer's own email. */
  replyTo: string;
  history: MessageSummary[];
}

/** Vendors with an approved, waiting or wait-listed application in the current season with a submitted business or public profile. Null when the account does not manage the market. */
async function candidatesFor(user: SessionUser, market: FarmerMarket): Promise<MessageCandidate[] | null> {
  const desk = await marketVendorDesk(user, market);
  if (!desk) return null;
  return desk.applications.flatMap((application): MessageCandidate[] =>
    application.vendor.canApprove && (application.status === 'approved' || application.status === 'pending' || application.status === 'waitlisted')
      ? [
          {
            vendorId: application.vendor.id,
            name: application.vendor.name,
            status: application.status,
            products: application.vendor.products,
            days: approvedSeasonDates(application.seasonLines ?? null)?.map(day =>
              new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }).toLowerCase()
            ) ?? application.days,
            needsPaperwork: application.progress.missingRequired > 0 || application.progress.rejected > 0,
          },
        ]
      : [],
  );
}

async function summarize(rows: (typeof marketMessages.$inferSelect)[]): Promise<MessageSummary[]> {
  if (rows.length === 0) return [];
  const statuses = await getDb()
    .select({ messageId: marketMessageRecipients.messageId, status: marketMessageRecipients.status })
    .from(marketMessageRecipients)
    .where(inArray(marketMessageRecipients.messageId, rows.map((row) => row.id)));
  const byMessage = new Map<string, string[]>();
  for (const row of statuses) byMessage.set(row.messageId, [...(byMessage.get(row.messageId) ?? []), row.status]);
  return rows.map((row) => ({
    id: row.id,
    marketId: row.marketId,
    marketName: row.marketName,
    subject: row.subject,
    snippet: messageSnippet(row.body),
    audienceLabel: row.audienceLabel,
    createdAt: row.createdAt,
    counts: deliveryCounts(byMessage.get(row.id) ?? []),
  }));
}

async function pausedFor(marketId: string): Promise<{ reason: string | null } | null> {
  const [row] = await getDb().select().from(marketMessageSettings).where(eq(marketMessageSettings.marketId, marketId)).limit(1);
  return row?.suspendedAt ? { reason: row.suspendedReason } : null;
}

/** Everything the organizer's Messages screens need for one market. */
export async function messageDesk(user: SessionUser, market: FarmerMarket): Promise<MessageDesk | null> {
  const candidates = await candidatesFor(user, market);
  if (!candidates) return null;
  const db = getDb();
  const [paused, rows] = await Promise.all([
    pausedFor(market.id),
    db.select().from(marketMessages).where(eq(marketMessages.marketId, market.id)).orderBy(desc(marketMessages.createdAt)).limit(50),
  ]);
  const dayAgo = Date.now() - DAY_MS;
  return {
    candidates,
    groups: {
      approved: candidates.filter((candidate) => candidate.status === 'approved').length,
      pending: candidates.filter((candidate) => candidate.status === 'pending').length,
      paperwork: candidates.filter((candidate) => candidate.needsPaperwork).length,
    },
    facets: audienceFacets(candidates),
    paused,
    sentToday: rows.filter((row) => row.createdAt.getTime() > dayAgo).length,
    dailyCap: DAILY_MESSAGE_CAP,
    replyTo: user.email,
    history: await summarize(rows),
  };
}

export interface MessageRecipientView {
  id: string;
  vendorName: string;
  status: DeliveryStatus;
  detail: string | null;
  /** The vendor opened it in their dashboard. */
  readInDashboard: boolean;
  complained: boolean;
}

export interface MessageDetail extends MessageSummary {
  body: string;
  replyTo: string;
  senderEmail: string | null;
  sentByRole: string;
  recipients: MessageRecipientView[];
}

async function detailOf(row: typeof marketMessages.$inferSelect): Promise<MessageDetail> {
  const db = getDb();
  const [recipients, [sender]] = await Promise.all([
    db
      .select({ recipient: marketMessageRecipients, vendorName: vendors.name })
      .from(marketMessageRecipients)
      .innerJoin(vendors, eq(vendors.id, marketMessageRecipients.vendorId))
      .where(eq(marketMessageRecipients.messageId, row.id))
      .orderBy(vendors.name),
    db.select({ email: userTable.email }).from(userTable).where(eq(userTable.id, row.sentBy)).limit(1),
  ]);
  return {
    id: row.id,
    marketId: row.marketId,
    marketName: row.marketName,
    subject: row.subject,
    snippet: messageSnippet(row.body),
    audienceLabel: row.audienceLabel,
    createdAt: row.createdAt,
    counts: deliveryCounts(recipients.map(({ recipient }) => recipient.status)),
    body: row.body,
    replyTo: row.replyTo,
    senderEmail: sender?.email ?? null,
    sentByRole: row.sentByRole,
    recipients: recipients.map(({ recipient, vendorName }) => ({
      id: recipient.id,
      vendorName: vendorName || 'Unnamed vendor',
      status: readDeliveryStatus(recipient.status),
      detail: recipient.detail,
      readInDashboard: recipient.readAt !== null,
      complained: recipient.complainedAt !== null,
    })),
  };
}

/** One sent message with every recipient's status. Loaded by id AND market, for someone who manages it. */
export async function marketMessageDetail(user: SessionUser, market: FarmerMarket, messageId: string): Promise<MessageDetail | null> {
  if (!UUID.test(messageId)) return null;
  if (!(await candidatesFor(user, market))) return null;
  const [row] = await getDb()
    .select()
    .from(marketMessages)
    .where(and(eq(marketMessages.id, messageId), eq(marketMessages.marketId, market.id)))
    .limit(1);
  return row ? detailOf(row) : null;
}

/**
 * Sends one message. The message row goes in first and is the claim on the
 * send; if the market turns out to be over a limit once earlier rows are
 * counted, the row backs out and nothing is sent.
 */
export async function sendMarketMessage(
  user: SessionUser,
  market: FarmerMarket,
  input: { subject: unknown; body: unknown; audience: unknown; starter?: unknown },
): Promise<MessageActionResult> {
  const candidates = await candidatesFor(user, market);
  if (!candidates) return { ok: false, error: 'You do not manage this market.' };

  const cleaned = cleanMessage(input);
  const audience = parseAudience(input.audience);
  const fieldErrors: MessageIssue[] = cleaned.ok ? [] : [...cleaned.errors];
  if (!audience) fieldErrors.push({ path: 'audience', message: 'Pick who gets this' });
  if (!cleaned.ok || !audience) return { ok: false, error: 'Some things need a fix before you send.', fieldErrors };

  const members = audienceMembers(audience, candidates);
  if (members.length === 0) return { ok: false, error: 'Nobody is in that group right now.', fieldErrors: [{ path: 'audience', message: 'Nobody is in that group right now' }] };

  const paused = await pausedFor(market.id);
  if (paused) return { ok: false, error: 'Farmer Markets has paused messages from this market. Get in touch with us to sort it out.' };

  const channel = messageChannel('email');
  const unavailable = channel.unavailable();
  if (unavailable) return { ok: false, error: unavailable };

  const db = getDb();
  const createdAt = new Date();
  const label = audienceLabel(audience, members.length);
  const [message] = await db
    .insert(marketMessages)
    .values({
      marketId: market.id,
      marketName: market.name,
      channel: channel.id,
      kind: findStarter(input.starter)?.id ?? 'custom',
      subject: cleaned.subject,
      body: cleaned.body,
      audience,
      audienceLabel: label,
      replyTo: user.email,
      sentBy: user.id,
      sentByRole: isAdmin(user) ? 'admin' : 'organizer',
      recipientCount: members.length,
      createdAt,
    })
    .returning({ id: marketMessages.id });

  const earlier = await db
    .select({ subject: marketMessages.subject, body: marketMessages.body, recipientCount: marketMessages.recipientCount, createdAt: marketMessages.createdAt })
    .from(marketMessages)
    .where(
      and(
        eq(marketMessages.marketId, market.id),
        ne(marketMessages.id, message.id),
        gt(marketMessages.createdAt, new Date(createdAt.getTime() - DAY_MS)),
        or(lt(marketMessages.createdAt, createdAt), and(eq(marketMessages.createdAt, createdAt), lt(marketMessages.id, message.id))),
      ),
    );
  const limit = sendingLimit(earlier, { subject: cleaned.subject, body: cleaned.body, recipientCount: members.length, createdAt });
  if (limit) {
    await db.delete(marketMessages).where(eq(marketMessages.id, message.id));
    return { ok: false, error: limit };
  }

  const vendorIds = members.map((member) => member.vendorId);
  const [accounts, optOuts] = await Promise.all([
    db
      .select({ vendorId: vendors.id, email: userTable.email, verified: userTable.emailVerified })
      .from(vendors)
      .innerJoin(userTable, eq(userTable.id, vendors.userId))
      .where(inArray(vendors.id, vendorIds)),
    db
      .select({ vendorId: marketMessageOptOuts.vendorId })
      .from(marketMessageOptOuts)
      .where(and(eq(marketMessageOptOuts.marketId, market.id), inArray(marketMessageOptOuts.vendorId, vendorIds))),
  ]);
  const emailOf = new Map(accounts.filter((row) => row.verified).map((row) => [row.vendorId, row.email]));
  const optedOut = new Set(optOuts.map((row) => row.vendorId));

  const recipients = await db
    .insert(marketMessageRecipients)
    .values(
      members.map((member) => {
        const address = emailOf.get(member.vendorId);
        const skip = optedOut.has(member.vendorId) ? 'opted_out' : address ? null : 'no_email';
        return {
          messageId: message.id,
          vendorId: member.vendorId,
          marketId: market.id,
          channel: channel.id,
          address: skip ? null : address,
          status: skip ? 'not_emailed' : 'queued',
          detail: skip,
          unsubscribeToken: randomBytes(24).toString('base64url'),
          createdAt,
        };
      }),
    )
    .returning({ id: marketMessageRecipients.id, address: marketMessageRecipients.address, token: marketMessageRecipients.unsubscribeToken });

  const outgoing = recipients.filter((row) => row.address);
  let sent = 0;
  for (let start = 0; start < outgoing.length; start += channel.batchSize) {
    const chunk = outgoing.slice(start, start + channel.batchSize);
    const results = await channel.send({
      fromName: senderName(market.name),
      replyTo: user.email,
      idempotencyKey: `market-message-${message.id}-${start}`,
      items: chunk.map((row) => ({
        recipientId: row.id,
        to: row.address!,
        unsubscribeUrl: marketUnsubscribeLink(row.token),
        ...marketMessageEmail({ marketName: market.name, subject: cleaned.subject, body: cleaned.body, unsubscribeToken: row.token }),
      })),
    });
    const now = new Date();
    const updates = results.map((result) =>
      db
        .update(marketMessageRecipients)
        .set(result.ok ? { status: 'sent', providerId: result.providerId, sentAt: now } : { status: 'failed', detail: result.error ?? 'Could not be sent' })
        .where(eq(marketMessageRecipients.id, result.recipientId)),
    );
    if (updates.length) await db.batch(updates as [(typeof updates)[number], ...(typeof updates)[number][]]);
    sent += results.filter((result) => result.ok).length;
  }

  const inDashboardOnly = recipients.length - outgoing.length;
  const people = (n: number) => `${n} ${n === 1 ? 'vendor' : 'vendors'}`;
  if (outgoing.length > 0 && sent === 0) {
    return { ok: false, error: 'The email service refused the message. Vendors can still read it in their dashboard, but no email went out.' };
  }
  const parts = [sent === outgoing.length ? `Emailed ${people(sent)}.` : `Emailed ${sent} of ${people(outgoing.length)}. The rest failed.`];
  if (outgoing.length === 0) parts[0] = 'No email went out.';
  if (inDashboardOnly > 0) parts.push(`${people(inDashboardOnly)} turned off email from you and will see it in their dashboard.`);
  return { ok: true, id: message.id, message: parts.join(' ') };
}

/* ------------------------------------------------------------------ *
 * Delivery events from the email provider
 * ------------------------------------------------------------------ */

/**
 * Moves one delivery along. Returns false when the provider id is not one of
 * ours (the site sends other email too). Safe to call twice with the same
 * event, and with events out of order.
 */
export async function recordDeliveryEvent(input: { providerId: string; event: DeliveryEvent; at: Date; detail?: string | null }): Promise<boolean> {
  if (!input.providerId || input.providerId.length > 200) return false;
  const db = getDb();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const [row] = await db.select().from(marketMessageRecipients).where(eq(marketMessageRecipients.providerId, input.providerId)).limit(1);
    if (!row) return false;
    const current = readDeliveryStatus(row.status);
    const status = nextDeliveryStatus(current, input.event);
    const set: Partial<typeof marketMessageRecipients.$inferInsert> = { status };
    if ((input.event === 'delivered' || input.event === 'opened') && !row.deliveredAt) set.deliveredAt = input.at;
    if (input.event === 'opened' && !row.openedAt) set.openedAt = input.at;
    if ((input.event === 'bounced' || input.event === 'failed') && !row.bouncedAt) {
      set.bouncedAt = input.at;
      if (status === input.event) set.detail = input.detail?.slice(0, 300) || null;
    }
    if (input.event === 'complained' && !row.complainedAt) set.complainedAt = input.at;
    // Guarded on the status that was read: if another event got in between, read again.
    const updated = await db
      .update(marketMessageRecipients)
      .set(set)
      .where(and(eq(marketMessageRecipients.id, row.id), eq(marketMessageRecipients.status, row.status)))
      .returning({ id: marketMessageRecipients.id });
    if (updated.length === 0) continue;
    if (input.event === 'complained') {
      await db.insert(marketMessageOptOuts).values({ vendorId: row.vendorId, marketId: row.marketId, source: 'complaint' }).onConflictDoNothing();
    }
    return true;
  }
  return true;
}

/* ------------------------------------------------------------------ *
 * The vendor's side
 * ------------------------------------------------------------------ */

export interface InboxMessage {
  /** The vendor's own copy (the recipient row). */
  id: string;
  marketId: string;
  marketName: string;
  subject: string;
  snippet: string;
  createdAt: Date;
  unread: boolean;
}

export interface VendorInbox {
  messages: InboxMessage[];
  /** Markets that have messaged this vendor, with whether their email is on. */
  markets: { id: string; name: string; emailOn: boolean }[];
}

/** Every message a market sent this vendor, newest first, emailed or not. */
export async function vendorInbox(user: SessionUser): Promise<VendorInbox> {
  const vendor = await deskVendor(user);
  if (!vendor) return { messages: [], markets: [] };
  const db = getDb();
  const [rows, optOuts] = await Promise.all([
    db
      .select({ recipient: marketMessageRecipients, message: marketMessages })
      .from(marketMessageRecipients)
      .innerJoin(marketMessages, eq(marketMessages.id, marketMessageRecipients.messageId))
      .where(eq(marketMessageRecipients.vendorId, vendor.id))
      .orderBy(desc(marketMessageRecipients.createdAt))
      .limit(200),
    db.select({ marketId: marketMessageOptOuts.marketId }).from(marketMessageOptOuts).where(eq(marketMessageOptOuts.vendorId, vendor.id)),
  ]);
  const off = new Set(optOuts.map((row) => row.marketId));
  const markets = new Map<string, { id: string; name: string; emailOn: boolean }>();
  for (const { message } of rows) {
    if (!markets.has(message.marketId)) markets.set(message.marketId, { id: message.marketId, name: message.marketName, emailOn: !off.has(message.marketId) });
  }
  return {
    messages: rows.map(({ recipient, message }) => ({
      id: recipient.id,
      marketId: message.marketId,
      marketName: message.marketName,
      subject: message.subject,
      snippet: messageSnippet(message.body),
      createdAt: message.createdAt,
      unread: recipient.readAt === null,
    })),
    markets: [...markets.values()],
  };
}

export async function unreadMessageCount(user: SessionUser): Promise<number> {
  const vendor = await deskVendor(user);
  if (!vendor) return 0;
  const [row] = await getDb()
    .select({ n: count() })
    .from(marketMessageRecipients)
    .where(and(eq(marketMessageRecipients.vendorId, vendor.id), isNull(marketMessageRecipients.readAt)));
  return row?.n ?? 0;
}

export interface VendorMessageView extends InboxMessage {
  body: string;
  replyTo: string;
  emailOn: boolean;
}

/** One message, loaded by id AND vendor. Opening it marks it read (not in an admin's preview). */
export async function vendorMessage(user: SessionUser, recipientId: string): Promise<VendorMessageView | null> {
  if (!UUID.test(recipientId)) return null;
  const vendor = await deskVendor(user);
  if (!vendor) return null;
  const db = getDb();
  const [found] = await db
    .select({ recipient: marketMessageRecipients, message: marketMessages })
    .from(marketMessageRecipients)
    .innerJoin(marketMessages, eq(marketMessages.id, marketMessageRecipients.messageId))
    .where(and(eq(marketMessageRecipients.id, recipientId), eq(marketMessageRecipients.vendorId, vendor.id)))
    .limit(1);
  if (!found) return null;
  const { recipient, message } = found;
  const [optOut] = await db
    .select({ marketId: marketMessageOptOuts.marketId })
    .from(marketMessageOptOuts)
    .where(and(eq(marketMessageOptOuts.vendorId, vendor.id), eq(marketMessageOptOuts.marketId, message.marketId)))
    .limit(1);
  if (recipient.readAt === null && !(await inVendorPreview(user))) {
    await db.update(marketMessageRecipients).set({ readAt: new Date() }).where(eq(marketMessageRecipients.id, recipient.id));
  }
  return {
    id: recipient.id,
    marketId: message.marketId,
    marketName: message.marketName,
    subject: message.subject,
    snippet: messageSnippet(message.body),
    createdAt: message.createdAt,
    unread: recipient.readAt === null,
    body: message.body,
    replyTo: message.replyTo,
    emailOn: !optOut,
  };
}

async function setOptOut(vendorId: string, marketId: string, optOut: boolean, source: 'link' | 'settings') {
  const db = getDb();
  if (optOut) await db.insert(marketMessageOptOuts).values({ vendorId, marketId, source }).onConflictDoNothing();
  else await db.delete(marketMessageOptOuts).where(and(eq(marketMessageOptOuts.vendorId, vendorId), eq(marketMessageOptOuts.marketId, marketId)));
}

/** The vendor's own switch for one market's email. Only for a market they applied to or heard from. */
export async function setMarketEmail(user: SessionUser, marketId: string, emailOn: boolean): Promise<MessageActionResult> {
  if (await inVendorPreview(user)) return { ok: false, error: PREVIEW_ERROR.ok ? '' : PREVIEW_ERROR.error };
  const vendor = await deskVendor(user);
  if (!vendor) return { ok: false, error: 'Set up your vendor page first.' };
  const db = getDb();
  const id = String(marketId).slice(0, 200);
  const [[heard], [applied]] = await Promise.all([
    db
      .select({ id: marketMessageRecipients.id })
      .from(marketMessageRecipients)
      .where(and(eq(marketMessageRecipients.vendorId, vendor.id), eq(marketMessageRecipients.marketId, id)))
      .limit(1),
    db
      .select({ id: vendorApplications.id })
      .from(vendorApplications)
      .where(and(eq(vendorApplications.vendorId, vendor.id), eq(vendorApplications.marketId, id)))
      .limit(1),
  ]);
  if (!heard && !applied) return { ok: false, error: 'We could not find that market.' };
  await setOptOut(vendor.id, id, !emailOn, 'settings');
  return { ok: true, message: emailOn ? 'Emails from this market are on.' : 'Emails from this market are off. You will still see its messages here.' };
}

/** The market behind a "Stop emails from this market" link, for the page that asks first. */
export async function marketForEmailToken(token: string): Promise<string | null> {
  if (!TOKEN.test(token)) return null;
  const [row] = await getDb()
    .select({ marketName: marketMessages.marketName })
    .from(marketMessageRecipients)
    .innerJoin(marketMessages, eq(marketMessages.id, marketMessageRecipients.messageId))
    .where(eq(marketMessageRecipients.unsubscribeToken, token))
    .limit(1);
  return row?.marketName ?? null;
}

/** From the link in every message. Unknown tokens get the same answer as known ones. */
export async function stopMarketEmailByToken(token: string): Promise<void> {
  if (!TOKEN.test(token)) return;
  const [row] = await getDb()
    .select({ vendorId: marketMessageRecipients.vendorId, marketId: marketMessageRecipients.marketId })
    .from(marketMessageRecipients)
    .where(eq(marketMessageRecipients.unsubscribeToken, token))
    .limit(1);
  if (row) await setOptOut(row.vendorId, row.marketId, true, 'link');
}

/* ------------------------------------------------------------------ *
 * Admin oversight
 * ------------------------------------------------------------------ */

export interface AdminSendingMarket {
  marketId: string;
  marketName: string;
  messages: number;
  lastSentAt: Date;
  paused: { reason: string | null; at: Date } | null;
}

export interface AdminMessages {
  messages: (MessageSummary & { senderEmail: string | null; sentByRole: string })[];
  markets: AdminSendingMarket[];
}

/** The latest messages from every market, and each sending market with its pause state. */
export async function adminMessages(admin: SessionUser, marketId?: string): Promise<AdminMessages> {
  if (!isAdmin(admin)) return { messages: [], markets: [] };
  const db = getDb();
  const [rows, all, settings] = await Promise.all([
    db
      .select({ message: marketMessages, senderEmail: userTable.email })
      .from(marketMessages)
      .leftJoin(userTable, eq(userTable.id, marketMessages.sentBy))
      .where(marketId ? eq(marketMessages.marketId, marketId) : undefined)
      .orderBy(desc(marketMessages.createdAt))
      .limit(100),
    db
      .select({ marketId: marketMessages.marketId, marketName: marketMessages.marketName, createdAt: marketMessages.createdAt })
      .from(marketMessages)
      .orderBy(desc(marketMessages.createdAt))
      .limit(2000),
    db.select().from(marketMessageSettings),
  ]);
  const summaries = await summarize(rows.map((row) => row.message));
  const paused = new Map(settings.filter((row) => row.suspendedAt).map((row) => [row.marketId, { reason: row.suspendedReason, at: row.suspendedAt! }]));
  const markets = new Map<string, AdminSendingMarket>();
  for (const row of all) {
    const known = markets.get(row.marketId);
    if (known) known.messages += 1;
    else markets.set(row.marketId, { marketId: row.marketId, marketName: row.marketName, messages: 1, lastSentAt: row.createdAt, paused: paused.get(row.marketId) ?? null });
  }
  return {
    messages: summaries.map((summary, index) => ({ ...summary, senderEmail: rows[index].senderEmail, sentByRole: rows[index].message.sentByRole })),
    markets: [...markets.values()],
  };
}

export async function adminMessage(admin: SessionUser, messageId: string): Promise<(MessageDetail & { paused: { reason: string | null } | null }) | null> {
  if (!isAdmin(admin) || !UUID.test(messageId)) return null;
  const [row] = await getDb().select().from(marketMessages).where(eq(marketMessages.id, messageId)).limit(1);
  if (!row) return null;
  const [detail, paused] = await Promise.all([detailOf(row), pausedFor(row.marketId)]);
  return { ...detail, paused };
}

/** Pause or resume one market's sending. Only for a market that has sent something. */
export async function setMarketSendingPaused(admin: SessionUser, marketId: string, paused: boolean, reason?: string): Promise<MessageActionResult> {
  if (!isAdmin(admin)) return { ok: false, error: 'Not allowed.' };
  const db = getDb();
  const id = String(marketId).slice(0, 200);
  const [known] = await db.select({ id: marketMessages.id }).from(marketMessages).where(eq(marketMessages.marketId, id)).limit(1);
  if (!known) return { ok: false, error: 'That market has not sent any messages.' };
  const now = new Date();
  const values = {
    suspendedAt: paused ? now : null,
    suspendedBy: paused ? admin.id : null,
    suspendedReason: paused ? reason?.trim().slice(0, 300) || null : null,
    updatedAt: now,
  };
  await db.insert(marketMessageSettings).values({ marketId: id, ...values }).onConflictDoUpdate({ target: marketMessageSettings.marketId, set: values });
  return { ok: true, message: paused ? 'Messages from this market are paused.' : 'This market can send messages again.' };
}
