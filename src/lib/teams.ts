/**
 * A market's team: who is on it, in which role, and the invitations that
 * bring people in.
 *
 * - Only an owner (or an admin) invites, removes, changes roles and hands
 *   over ownership. Anyone on the team can leave.
 * - A market always keeps at least one owner: the last owner cannot be
 *   removed, demoted or leave. The check is inside the same SQL statement as
 *   the write, because the neon-http driver has no interactive transactions.
 * - An invitation gives nothing by itself. The invited person signs in with
 *   the invited email (proven by a sign-in code) and accepts; only then is a
 *   `market_managers` row written.
 *
 * What each role may do is in ./marketRoles.ts and checked through
 * ./marketAccess.ts.
 */
import 'server-only';
import { and, asc, count, desc, eq, gt, sql } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import type { FarmerMarket } from '@/app/api/markets/data';
import { getMarketsByIds, isAdmin, type ActionResult, type SessionUser } from './organizer';
import { adminEmails, sendOrganizerEmail } from './organizerEmails';
import { marketAccess } from './marketAccess';
import { ROLE_LABELS, isMarketRole, type MarketRole } from './marketRoles';
import { notify, notifyMarketTeam } from './notify';
import { teamInviteEmail } from './teamEmails';
import { absoluteUrl } from './site';

const { user: userTable, marketManagers, marketTeamInvites } = dbSchema;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Team size, open invitations included. */
export const MAX_TEAM_SIZE = 25;
/** Invitation emails one market may send in a day, resends included. */
export const MAX_TEAM_INVITES_PER_DAY = 20;
/** How many times one invitation can be emailed: the first send and one resend. */
export const MAX_TEAM_INVITE_SENDS = 2;

const NOT_OWNER: ActionResult = { ok: false, error: 'Only an owner of this market can change the team.' };
const LAST_OWNER: ActionResult = { ok: false, error: 'A market needs at least one owner. Make someone else an owner first.' };

export interface TeamMember {
  userId: string;
  name: string;
  email: string;
  role: MarketRole;
  since: Date;
  you: boolean;
}

export interface TeamInvite {
  id: string;
  email: string;
  role: MarketRole;
  sentAt: Date;
  canResend: boolean;
}

export interface MarketTeam {
  members: TeamMember[];
  invites: TeamInvite[];
  /** The viewer's own role; null for an admin who is not on the team. */
  yourRole: MarketRole | null;
  /** The viewer may invite, remove and change roles. */
  canManageTeam: boolean;
  owners: number;
}

function roleOf(value: string): MarketRole {
  return isMarketRole(value) ? value : 'helper';
}

const ROLE_ORDER: Record<MarketRole, number> = { owner: 0, manager: 1, helper: 2 };

/** The team as one of its members (or an admin) sees it. Null without access. */
export async function marketTeam(user: SessionUser, market: FarmerMarket): Promise<MarketTeam | null> {
  const access = await marketAccess(user, market.id);
  if (!access.can('view')) return null;
  const db = getDb();
  const canManageTeam = access.can('team');
  const [members, invites] = await Promise.all([
    db
      .select({ userId: marketManagers.userId, role: marketManagers.role, since: marketManagers.createdAt, name: userTable.name, email: userTable.email })
      .from(marketManagers)
      .innerJoin(userTable, eq(userTable.id, marketManagers.userId))
      .where(eq(marketManagers.marketId, market.id))
      .orderBy(asc(marketManagers.createdAt)),
    // Only owners see who has been invited.
    canManageTeam
      ? db
          .select()
          .from(marketTeamInvites)
          .where(and(eq(marketTeamInvites.marketId, market.id), eq(marketTeamInvites.status, 'pending')))
          .orderBy(desc(marketTeamInvites.createdAt))
      : Promise.resolve([]),
  ]);
  const list = members
    .map((row) => ({ userId: row.userId, name: row.name, email: row.email, role: roleOf(row.role), since: row.since, you: row.userId === user.id }))
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.since.getTime() - b.since.getTime());
  return {
    members: list,
    invites: invites.map((row) => ({
      id: row.id,
      email: row.email,
      role: roleOf(row.role),
      sentAt: row.lastSentAt,
      canResend: row.sendCount < MAX_TEAM_INVITE_SENDS,
    })),
    yourRole: access.role,
    canManageTeam,
    owners: list.filter((member) => member.role === 'owner').length,
  };
}

async function sentToday(marketId: string): Promise<number> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const [row] = await getDb()
    .select({ n: sql<number>`coalesce(sum(${marketTeamInvites.sendCount}), 0)` })
    .from(marketTeamInvites)
    .where(and(eq(marketTeamInvites.marketId, marketId), gt(marketTeamInvites.lastSentAt, since)));
  return Number(row?.n ?? 0);
}

function joinUrl(inviteId: string): string {
  return absoluteUrl(`/dashboard/join/${inviteId}`);
}

export async function inviteTeammate(user: SessionUser, market: FarmerMarket, input: { email: string; role: string }): Promise<ActionResult> {
  if (!(await marketAccess(user, market.id)).can('team')) return NOT_OWNER;
  const email = input.email.trim().toLowerCase();
  if (!EMAIL.test(email) || email.length > 254) return { ok: false, error: 'That email address does not look right.' };
  if (!isMarketRole(input.role)) return { ok: false, error: 'Pick a role.' };
  if (email === user.email.toLowerCase()) return { ok: false, error: 'That is your own address. You are already on the team.' };
  if (adminEmails().includes(email)) return { ok: false, error: 'That address belongs to Farmer Markets staff, who can already help with any market.' };
  const role = input.role;
  const db = getDb();

  const [[onTeam], [size], [open], today] = await Promise.all([
    db
      .select({ userId: marketManagers.userId })
      .from(marketManagers)
      .innerJoin(userTable, eq(userTable.id, marketManagers.userId))
      .where(and(eq(marketManagers.marketId, market.id), eq(userTable.email, email)))
      .limit(1),
    db.select({ n: count() }).from(marketManagers).where(eq(marketManagers.marketId, market.id)),
    db
      .select({ n: count() })
      .from(marketTeamInvites)
      .where(and(eq(marketTeamInvites.marketId, market.id), eq(marketTeamInvites.status, 'pending'))),
    sentToday(market.id),
  ]);
  if (onTeam) return { ok: false, error: 'They are already on the team. Change their role in the list above.' };
  if ((size?.n ?? 0) + (open?.n ?? 0) >= MAX_TEAM_SIZE) return { ok: false, error: `A team can have up to ${MAX_TEAM_SIZE} people, invitations included.` };
  if (today >= MAX_TEAM_INVITES_PER_DAY) return { ok: false, error: 'That is a lot of invitations for one day. Try again tomorrow.' };

  const [invite] = await db
    .insert(marketTeamInvites)
    .values({ marketId: market.id, email, role, invitedBy: user.id })
    .onConflictDoNothing()
    .returning({ id: marketTeamInvites.id });
  if (!invite) return { ok: false, error: 'They already have an invitation waiting. You can send it again from the list.' };

  await sendOrganizerEmail(
    email,
    teamInviteEmail({ marketName: market.name, inviterEmail: user.email, role, joinUrl: joinUrl(invite.id) }),
    user.email,
  );
  // Someone who already has an account also sees it in their bell.
  const [account] = await db.select({ id: userTable.id }).from(userTable).where(eq(userTable.email, email)).limit(1);
  if (account) {
    await notify({
      to: account.id,
      kind: 'team_invite',
      title: `You are invited to help run ${market.name}`,
      body: `As ${ROLE_LABELS[role].toLowerCase()}. Tap to answer.`,
      href: `/dashboard/join/${invite.id}`,
      marketId: market.id,
    });
  }
  return { ok: true, message: `Invitation sent to ${email}.` };
}

export async function resendTeamInvite(user: SessionUser, market: FarmerMarket, inviteId: string): Promise<ActionResult> {
  if (!UUID.test(inviteId)) return { ok: false, error: 'Unknown invitation.' };
  if (!(await marketAccess(user, market.id)).can('team')) return NOT_OWNER;
  if ((await sentToday(market.id)) >= MAX_TEAM_INVITES_PER_DAY) return { ok: false, error: 'That is a lot of invitations for one day. Try again tomorrow.' };
  const [invite] = await getDb()
    .update(marketTeamInvites)
    .set({ sendCount: sql`${marketTeamInvites.sendCount} + 1`, lastSentAt: new Date() })
    .where(
      and(
        eq(marketTeamInvites.id, inviteId),
        eq(marketTeamInvites.marketId, market.id),
        eq(marketTeamInvites.status, 'pending'),
        sql`${marketTeamInvites.sendCount} < ${MAX_TEAM_INVITE_SENDS}`,
      ),
    )
    .returning();
  if (!invite) return { ok: false, error: 'This invitation was already sent twice, or is no longer open.' };
  await sendOrganizerEmail(
    invite.email,
    teamInviteEmail({ marketName: market.name, inviterEmail: user.email, role: roleOf(invite.role), joinUrl: joinUrl(invite.id) }),
    user.email,
  );
  return { ok: true, message: `Sent again to ${invite.email}.` };
}

export async function revokeTeamInvite(user: SessionUser, market: FarmerMarket, inviteId: string): Promise<ActionResult> {
  if (!UUID.test(inviteId)) return { ok: false, error: 'Unknown invitation.' };
  if (!(await marketAccess(user, market.id)).can('team')) return NOT_OWNER;
  const [invite] = await getDb()
    .update(marketTeamInvites)
    .set({ status: 'revoked', respondedAt: new Date() })
    .where(and(eq(marketTeamInvites.id, inviteId), eq(marketTeamInvites.marketId, market.id), eq(marketTeamInvites.status, 'pending')))
    .returning({ id: marketTeamInvites.id });
  return invite ? { ok: true, message: 'Invitation cancelled.' } : { ok: false, error: 'This invitation is no longer open.' };
}

export interface InviteForUser {
  id: string;
  role: MarketRole;
  market: FarmerMarket;
  inviterEmail: string | null;
  /** 'open', or why it cannot be accepted. */
  state: 'open' | 'other_account' | 'closed' | 'already_member';
  /** The address it was sent to, masked unless it is the viewer's own. */
  sentTo: string;
}

function mask(email: string): string {
  const [name, domain] = email.split('@');
  return `${name.slice(0, 2)}${'•'.repeat(Math.max(1, Math.min(6, name.length - 2)))}@${domain}`;
}

/** One invitation as the signed-in person sees it on the join page. */
export async function teamInviteFor(user: SessionUser, inviteId: string): Promise<InviteForUser | null> {
  if (!UUID.test(inviteId)) return null;
  const db = getDb();
  const [invite] = await db.select().from(marketTeamInvites).where(eq(marketTeamInvites.id, inviteId)).limit(1);
  if (!invite) return null;
  const [[market], [inviter], access] = await Promise.all([
    getMarketsByIds([invite.marketId]),
    db.select({ email: userTable.email }).from(userTable).where(eq(userTable.id, invite.invitedBy)).limit(1),
    marketAccess(user, invite.marketId),
  ]);
  if (!market) return null;
  const mine = invite.email === user.email.toLowerCase();
  const state = access.role ? 'already_member' : invite.status !== 'pending' ? 'closed' : mine ? 'open' : 'other_account';
  return {
    id: invite.id,
    role: roleOf(invite.role),
    market,
    inviterEmail: inviter?.email ?? null,
    state,
    sentTo: mine ? invite.email : mask(invite.email),
  };
}

/** Open invitations for the signed-in account's own email, for the dashboard home. */
export async function openInvitesFor(user: SessionUser): Promise<{ id: string; role: MarketRole; market: FarmerMarket }[]> {
  if (!user.emailVerified) return [];
  const rows = await getDb()
    .select()
    .from(marketTeamInvites)
    .where(and(eq(marketTeamInvites.email, user.email.toLowerCase()), eq(marketTeamInvites.status, 'pending')))
    .orderBy(desc(marketTeamInvites.createdAt))
    .limit(10);
  if (rows.length === 0) return [];
  const markets = new Map((await getMarketsByIds(rows.map((row) => row.marketId))).map((market) => [market.id, market]));
  return rows.flatMap((row) => {
    const market = markets.get(row.marketId);
    return market ? [{ id: row.id, role: roleOf(row.role), market }] : [];
  });
}

/**
 * Accept or decline. The account's verified email must be the invited one,
 * so a forwarded link gives nobody else access.
 */
export async function answerTeamInvite(user: SessionUser, inviteId: string, accept: boolean): Promise<ActionResult & { slug?: string }> {
  if (!UUID.test(inviteId)) return { ok: false, error: 'Unknown invitation.' };
  if (!user.emailVerified) return { ok: false, error: 'Confirm your email first.' };
  const db = getDb();
  const now = new Date();
  const [invite] = await db
    .update(marketTeamInvites)
    .set({ status: accept ? 'accepted' : 'declined', respondedAt: now, acceptedBy: accept ? user.id : null })
    .where(and(eq(marketTeamInvites.id, inviteId), eq(marketTeamInvites.email, user.email.toLowerCase()), eq(marketTeamInvites.status, 'pending')))
    .returning();
  if (!invite) return { ok: false, error: 'This invitation is no longer open, or it was sent to a different email address.' };
  const [market] = await getMarketsByIds([invite.marketId]);
  if (!accept) return { ok: true, message: 'Declined.' };

  const role = roleOf(invite.role);
  await db
    .insert(marketManagers)
    .values({ userId: user.id, marketId: invite.marketId, role, approvedBy: invite.invitedBy })
    // Already on the team (an admin added them meanwhile): keep the role they have.
    .onConflictDoNothing();
  await notifyMarketTeam(
    invite.marketId,
    {
      kind: 'team_joined',
      title: `${user.name || user.email} joined ${market?.name ?? 'your market'}`,
      body: `As ${ROLE_LABELS[role].toLowerCase()}.`,
      href: market ? `/dashboard/markets/${market.slug}/team` : '/dashboard',
    },
    { roles: ['owner'], except: user.id },
  );
  return { ok: true, message: `You are on the team as ${ROLE_LABELS[role].toLowerCase()}.`, slug: market?.slug };
}

/** SQL: this market has another owner besides `userId`. Used inside the guarded writes below. */
function anotherOwner(marketId: string, userId: string) {
  return sql`exists (select 1 from ${marketManagers} other where other.market_id = ${marketId} and other.role = 'owner' and other.user_id <> ${userId})`;
}

export async function changeTeamRole(user: SessionUser, market: FarmerMarket, memberId: string, role: string): Promise<ActionResult> {
  if (!isMarketRole(role)) return { ok: false, error: 'Pick a role.' };
  if (!(await marketAccess(user, market.id)).can('team')) return NOT_OWNER;
  const db = getDb();
  const [current] = await db
    .select({ role: marketManagers.role })
    .from(marketManagers)
    .where(and(eq(marketManagers.marketId, market.id), eq(marketManagers.userId, memberId)))
    .limit(1);
  if (!current) return { ok: false, error: 'That person is not on the team any more.' };
  if (current.role === role) return { ok: true };
  const [changed] = await db
    .update(marketManagers)
    .set({ role })
    .where(
      and(
        eq(marketManagers.marketId, market.id),
        eq(marketManagers.userId, memberId),
        // Taking the owner role away needs another owner to remain.
        role === 'owner' ? undefined : sql`(${marketManagers.role} <> 'owner' or ${anotherOwner(market.id, memberId)})`,
      ),
    )
    .returning({ userId: marketManagers.userId });
  if (!changed) return LAST_OWNER;
  if (memberId !== user.id) {
    await notify({
      to: memberId,
      kind: 'team_changed',
      title: `You are now ${role === 'owner' ? 'an' : 'a'} ${ROLE_LABELS[role].toLowerCase()} of ${market.name}`,
      href: `/dashboard/markets/${market.slug}/team`,
      marketId: market.id,
    });
  }
  return { ok: true, message: `Role changed to ${ROLE_LABELS[role].toLowerCase()}.` };
}

/** Remove someone else (owners and admins), or leave (anyone, with `memberId` their own id). */
export async function removeTeamMember(user: SessionUser, market: FarmerMarket, memberId: string): Promise<ActionResult> {
  const leaving = memberId === user.id;
  const access = await marketAccess(user, market.id);
  if (leaving ? !access.role : !access.can('team')) return leaving ? { ok: false, error: 'You are not on this team.' } : NOT_OWNER;
  const db = getDb();
  const [removed] = await db
    .delete(marketManagers)
    .where(
      and(
        eq(marketManagers.marketId, market.id),
        eq(marketManagers.userId, memberId),
        sql`(${marketManagers.role} <> 'owner' or ${anotherOwner(market.id, memberId)})`,
      ),
    )
    .returning({ userId: marketManagers.userId });
  if (!removed) {
    const [still] = await db
      .select({ userId: marketManagers.userId })
      .from(marketManagers)
      .where(and(eq(marketManagers.marketId, market.id), eq(marketManagers.userId, memberId)))
      .limit(1);
    return still ? LAST_OWNER : { ok: false, error: 'That person is not on the team any more.' };
  }
  if (leaving) {
    await notifyMarketTeam(
      market.id,
      { kind: 'team_changed', title: `${user.name || user.email} left the ${market.name} team`, href: `/dashboard/markets/${market.slug}/team` },
      { roles: ['owner'] },
    );
    return { ok: true, message: `You left ${market.name}.` };
  }
  await notify({ to: memberId, kind: 'team_changed', title: `You were removed from the ${market.name} team`, href: '/dashboard', marketId: market.id });
  return { ok: true, message: 'Removed from the team.' };
}

/**
 * Hand the market to another team member: they become an owner and the
 * current owner steps down to manager, in one batch so there is never a
 * moment without an owner.
 */
export async function transferOwnership(user: SessionUser, market: FarmerMarket, memberId: string): Promise<ActionResult> {
  const access = await marketAccess(user, market.id);
  if (access.role !== 'owner' && !isAdmin(user)) return NOT_OWNER;
  if (memberId === user.id) return { ok: false, error: 'You already own this market.' };
  const db = getDb();
  const [target] = await db
    .select({ userId: marketManagers.userId })
    .from(marketManagers)
    .where(and(eq(marketManagers.marketId, market.id), eq(marketManagers.userId, memberId)))
    .limit(1);
  if (!target) return { ok: false, error: 'Pick someone who is already on the team. Invite them first if they are not.' };
  await db.batch([
    db.update(marketManagers).set({ role: 'owner' }).where(and(eq(marketManagers.marketId, market.id), eq(marketManagers.userId, memberId))),
    db
      .update(marketManagers)
      .set({ role: 'manager' })
      .where(
        and(
          eq(marketManagers.marketId, market.id),
          eq(marketManagers.userId, user.id),
          // Only step down if the new owner is really there.
          anotherOwner(market.id, user.id),
        ),
      ),
  ]);
  await notify({
    to: memberId,
    kind: 'team_changed',
    title: `You are now the owner of ${market.name}`,
    body: 'You can add and remove people on the team.',
    href: `/dashboard/markets/${market.slug}/team`,
    marketId: market.id,
  });
  return { ok: true, message: 'Ownership handed over. You are now a manager.' };
}
