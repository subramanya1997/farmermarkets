/**
 * The one permission check for a market's team.
 *
 *   const access = await marketAccess(user, market.id);
 *   if (!access.can('manage')) return { ok: false, error: 'You do not manage this market.' };
 *
 * or, in one line, `await canInMarket(user, market.id, 'market_day')`.
 *
 * Roles and what they grant are in ./marketRoles.ts. An admin may do
 * everything at every market. `canManageMarket` in ./organizer.ts is
 * `can('manage')`, so code written against it already keeps helpers out;
 * a screen that helpers should reach asks for `view` or `market_day` here.
 */
import 'server-only';
import { cache } from 'react';
import { and, eq } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import { adminEmails } from './organizerEmails';
import { isMarketRole, roleCan, type MarketPermission, type MarketRole } from './marketRoles';

const { marketManagers } = dbSchema;

interface AccessUser {
  id: string;
  email: string;
  emailVerified: boolean;
}

export interface MarketAccess {
  /** The account's role on this market's team, or null when it is not on it. */
  role: MarketRole | null;
  admin: boolean;
  can(permission: MarketPermission): boolean;
}

/** One lookup per account and market per request. */
const storedRole = cache(async (userId: string, marketId: string): Promise<MarketRole | null> => {
  const [row] = await getDb()
    .select({ role: marketManagers.role })
    .from(marketManagers)
    .where(and(eq(marketManagers.userId, userId), eq(marketManagers.marketId, marketId)))
    .limit(1);
  if (!row) return null;
  // A value we do not know is treated as the least it could be.
  return isMarketRole(row.role) ? row.role : 'helper';
});

function isAdminUser(user: AccessUser): boolean {
  return user.emailVerified && adminEmails().includes(user.email.toLowerCase());
}

export async function marketAccess(user: AccessUser, marketId: string): Promise<MarketAccess> {
  const admin = isAdminUser(user);
  const role = user.emailVerified ? await storedRole(user.id, marketId) : null;
  return { role, admin, can: (permission) => admin || roleCan(role, permission) };
}

export async function canInMarket(user: AccessUser, marketId: string, permission: MarketPermission): Promise<boolean> {
  return (await marketAccess(user, marketId)).can(permission);
}

/** The account's role at each market it is on the team of. */
export async function marketRolesFor(userId: string): Promise<Map<string, MarketRole>> {
  const rows = await getDb()
    .select({ marketId: marketManagers.marketId, role: marketManagers.role })
    .from(marketManagers)
    .where(eq(marketManagers.userId, userId));
  return new Map(rows.map((row) => [row.marketId, isMarketRole(row.role) ? row.role : 'helper']));
}
