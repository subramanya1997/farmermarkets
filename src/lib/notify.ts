/**
 * The notification bell: a short in-app list of things that need an
 * account's attention, shown in the dashboard shell for organizers, vendors
 * and admins.
 *
 * To tell someone about something, call `notify()` after the write that
 * caused it:
 *
 *   await notify({
 *     to: vendor.userId,                 // one account id, or several
 *     kind: 'application_decided',       // a short code, used to group repeats
 *     title: 'Riverside Market approved your application',
 *     body: 'You are now listed on the market page.',   // optional second line
 *     href: '/vendor/markets',           // where a tap goes; a same-site path
 *     marketId: market.id,               // optional
 *   });
 *
 * `notifyMarketTeam(marketId, …)` reaches a market's owners and managers (or
 * the roles you name) and `notifyAdmins(…)` reaches the admins.
 *
 * Rules that keep it safe to call from anywhere:
 * - It never throws and never blocks the caller's result: a failure is logged.
 * - `title` and `body` are stored as plain text and always rendered escaped.
 *   Keep them short (they are cut to 140 and 240 characters).
 * - `href` must be a path on this site; anything else is dropped to '/'.
 * - A repeat of an unread notification (same account, kind and href) replaces
 *   it instead of stacking, so ten applications are one line, not ten.
 * - It is in-app only. It sends no email; emails stay with the code that
 *   already sends them.
 */
import 'server-only';
import { and, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import { adminEmails } from './organizerEmails';
import type { MarketRole } from './marketRoles';

const { notifications, marketManagers, user: userTable } = dbSchema;

/** Kinds in use today. Any short lowercase code works; add yours here so the list stays readable. */
export type NotificationKind =
  | 'market_opening'
  | 'application_new'
  | 'application_decided'
  | 'profile_decided'
  | 'claim_decided'
  | 'listing_decided'
  | 'team_invite'
  | 'team_joined'
  | 'team_changed'
  | 'vendor_invite_accepted'
  | 'self_published'
  | (string & {});

export interface NotifyInput {
  /** Account id or ids (`user.id`). */
  to: string | readonly string[];
  kind: NotificationKind;
  title: string;
  body?: string | null;
  href: string;
  marketId?: string | null;
}

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string;
  /** ISO instant. */
  createdAt: string;
  read: boolean;
}

const MAX_RECIPIENTS = 200;

function safeHref(href: string): string {
  return /^\/(?!\/)[^\s]*$/.test(href) ? href.slice(0, 500) : '/';
}

function clean(text: string, max: number): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, max);
}

export async function notify(input: NotifyInput): Promise<void> {
  try {
    const recipients = [...new Set([input.to].flat().filter((id): id is string => typeof id === 'string' && id.length > 0))].slice(0, MAX_RECIPIENTS);
    const title = clean(input.title, 140);
    if (recipients.length === 0 || !title) return;
    const kind = clean(input.kind, 40) || 'note';
    const href = safeHref(input.href);
    const body = input.body ? clean(input.body, 240) || null : null;
    const db = getDb();
    // Replace an unread repeat instead of stacking another line.
    await db
      .delete(notifications)
      .where(and(inArray(notifications.userId, recipients), eq(notifications.kind, kind), eq(notifications.href, href), isNull(notifications.readAt)));
    await db.insert(notifications).values(recipients.map((userId) => ({ userId, kind, title, body, href, marketId: input.marketId ?? null })));
  } catch (error) {
    console.error('notify failed:', error);
  }
}

/** A market's owners and managers by default; pass `roles` to widen or narrow it, `except` to skip whoever did the thing. */
export async function notifyMarketTeam(
  marketId: string,
  input: Omit<NotifyInput, 'to' | 'marketId'>,
  options: { roles?: readonly MarketRole[]; except?: string } = {},
): Promise<void> {
  try {
    const roles = options.roles ?? ['owner', 'manager'];
    const rows = await getDb()
      .select({ userId: marketManagers.userId })
      .from(marketManagers)
      .where(and(eq(marketManagers.marketId, marketId), inArray(marketManagers.role, [...roles])));
    await notify({ ...input, marketId, to: rows.map((row) => row.userId).filter((id) => id !== options.except) });
  } catch (error) {
    console.error('notifyMarketTeam failed:', error);
  }
}

export async function notifyAdmins(input: Omit<NotifyInput, 'to'>): Promise<void> {
  try {
    const emails = adminEmails();
    if (emails.length === 0) return;
    const rows = await getDb()
      .select({ id: userTable.id })
      .from(userTable)
      .where(and(inArray(userTable.email, emails), eq(userTable.emailVerified, true)));
    await notify({ ...input, to: rows.map((row) => row.id) });
  } catch (error) {
    console.error('notifyAdmins failed:', error);
  }
}

/** The newest notifications for the bell, and how many are unread in all. */
export async function notificationsFor(userId: string, limit = 20): Promise<{ items: NotificationItem[]; unread: number }> {
  try {
    const db = getDb();
    const [rows, [unread]] = await Promise.all([
      db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(limit),
      db.select({ n: count() }).from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt))),
    ]);
    return {
      items: rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title,
        body: row.body,
        href: row.href,
        createdAt: row.createdAt.toISOString(),
        read: row.readAt !== null,
      })),
      unread: unread?.n ?? 0,
    };
  } catch (error) {
    // The bell is never a reason for a dashboard not to load.
    console.error('notificationsFor failed:', error);
    return { items: [], unread: 0 };
  }
}

/** Marks the account's own notifications read: the ones named, or all of them. */
export async function markNotificationsRead(userId: string, ids?: readonly string[]): Promise<void> {
  const wanted = ids?.filter((id) => /^[0-9a-f-]{36}$/.test(id)).slice(0, 100);
  if (ids && (!wanted || wanted.length === 0)) return;
  await getDb()
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt), ...(wanted ? [inArray(notifications.id, wanted)] : [])));
}

export interface OpeningNotice {
  userId: string;
  revision: string;
  marketId: string;
  seasonId: string | null;
  current: boolean;
  deliveryKey: string;
  title: string;
  body: string;
  href: string;
}

/**
 * Insert once even if cron retries after the recipient has read the alert.
 * Check the subscription revision and vendor activity in the insert itself:
 * someone may have opted out, moved or applied during the discovery scan.
 * Unlike notify(), let failures reach the scheduler for a safe retry.
 */
export async function notifyMarketOpenings(notices: OpeningNotice[]): Promise<number> {
  const { vendorMarketAlerts, vendorApplications, seasonApplicationDrafts, vendors } = dbSchema;
  let delivered = 0;
  for (let i = 0; i < notices.length; i += MAX_RECIPIENTS) {
    const rows = notices.slice(i, i + MAX_RECIPIENTS).map(n => sql`(
      ${n.userId}, ${n.revision}::uuid, ${n.marketId}, ${n.seasonId}::uuid, ${n.current}::boolean,
      ${n.deliveryKey}, ${clean(n.title, 140)}, ${clean(n.body, 240)}, ${safeHref(n.href)}
    )`);
    const result = await getDb().execute(sql`
      insert into ${notifications} (user_id, kind, market_id, delivery_key, title, body, href)
      select n.account, 'market_opening', n.market, n.delivery, n.title, n.body, n.href
      from (values ${sql.join(rows, sql`, `)}) as n(account, revision, market, season, is_current, delivery, title, body, href)
      join ${vendorMarketAlerts} as pref on pref.user_id = n.account and pref.revision = n.revision
      join ${userTable} as u on u.id = n.account and u.email_verified
      left join ${vendors} as v on v.user_id = n.account
      where v.suspended_at is null
        and not exists (
          select 1 from ${vendorApplications} a where a.vendor_id = v.id and a.market_id = n.market
            and (a.season_id = n.season or (n.is_current and a.season_id is null))
        )
        and not exists (
          select 1 from ${seasonApplicationDrafts} d where d.vendor_id = v.id and d.season_id = n.season
        )
      on conflict do nothing returning id
    `);
    delivered += result.rows.length;
  }
  return delivered;
}
