/**
 * Team roles for a market and what each may do. Pure module: the server
 * checks in ./marketAccess.ts and the team screens both read it, so the
 * words on screen and the rule that is enforced cannot drift apart.
 *
 * - owner: everything, including the team itself.
 * - manager: everything except the team.
 * - helper: read only, plus market-day tasks (checking vendors in).
 */
export const MARKET_ROLES = ['owner', 'manager', 'helper'] as const;
export type MarketRole = (typeof MARKET_ROLES)[number];

/**
 * - `view`: open the market's dashboard and read what is there.
 * - `market_day`: do market-day tasks, such as marking who showed up.
 * - `manage`: change things: the listing, photos, updates, vendors, imports.
 * - `team`: invite and remove people, change roles, hand over ownership.
 */
export const MARKET_PERMISSIONS = ['view', 'market_day', 'manage', 'team'] as const;
export type MarketPermission = (typeof MARKET_PERMISSIONS)[number];

const GRANTS: Record<MarketRole, readonly MarketPermission[]> = {
  owner: ['view', 'market_day', 'manage', 'team'],
  manager: ['view', 'market_day', 'manage'],
  helper: ['view', 'market_day'],
};

export function isMarketRole(value: unknown): value is MarketRole {
  return typeof value === 'string' && (MARKET_ROLES as readonly string[]).includes(value);
}

/** Unknown or missing roles get nothing. */
export function roleCan(role: MarketRole | null | undefined, permission: MarketPermission): boolean {
  return role ? GRANTS[role].includes(permission) : false;
}

export const ROLE_LABELS: Record<MarketRole, string> = {
  owner: 'Owner',
  manager: 'Manager',
  helper: 'Helper',
};

/** One plain line per role, shown wherever someone picks one. */
export const ROLE_SUMMARIES: Record<MarketRole, string> = {
  owner: 'Can do everything, including adding and removing people.',
  manager: 'Can edit the listing and work with vendors. Cannot change the team.',
  helper: 'Can look, and help on market day. Cannot change anything else.',
};

/**
 * May the team lose this owner (by removal, leaving or a role change)? Only
 * when another owner stays. `owners` counts the owners before the change.
 */
export function canDropOwner(role: MarketRole, owners: number): boolean {
  return role !== 'owner' || owners > 1;
}
