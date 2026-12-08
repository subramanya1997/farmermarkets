/**
 * Per-market switches and the write side of the audit feed. Depends on the
 * database only, so ./organizer.ts, ./marketUpdates.ts and the team code can
 * all call it without import cycles. Reading the feed and undoing entries is
 * in ./marketAudit.ts.
 */
import 'server-only';
import { eq, inArray } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';

const { marketSettings, marketAuditLog } = dbSchema;

export interface MarketSettings {
  /** An admin put this market back under review: edits and photos wait again. */
  reviewRequired: boolean;
  setupDismissedAt: Date | null;
  setupListingCheckedAt: Date | null;
  setupLinkSharedAt: Date | null;
}

const DEFAULTS: MarketSettings = { reviewRequired: false, setupDismissedAt: null, setupListingCheckedAt: null, setupLinkSharedAt: null };

export async function marketSettingsFor(marketId: string): Promise<MarketSettings> {
  const [row] = await getDb().select().from(marketSettings).where(eq(marketSettings.marketId, marketId)).limit(1);
  return row ?? DEFAULTS;
}

export async function marketSettingsMap(marketIds: readonly string[]): Promise<Map<string, MarketSettings>> {
  if (marketIds.length === 0) return new Map();
  const rows = await getDb().select().from(marketSettings).where(inArray(marketSettings.marketId, [...marketIds]));
  return new Map(rows.map((row) => [row.marketId, row]));
}

export async function updateMarketSettings(
  marketId: string,
  patch: Partial<Pick<MarketSettings, 'reviewRequired' | 'setupDismissedAt' | 'setupListingCheckedAt' | 'setupLinkSharedAt'>>,
  updatedBy: string,
): Promise<void> {
  const now = new Date();
  await getDb()
    .insert(marketSettings)
    .values({ marketId, ...patch, updatedAt: now, updatedBy })
    .onConflictDoUpdate({ target: marketSettings.marketId, set: { ...patch, updatedAt: now, updatedBy } });
}

/** What the audit feed records. `before` and `after` depend on the kind; see ./marketAudit.ts. */
export type AuditKind = 'listing' | 'photo_added' | 'photo_removed' | 'update_posted' | 'update_edited';

export interface AuditEntry {
  marketId: string;
  actorId: string;
  kind: AuditKind;
  /** One plain line: "Days and hours, Payments". */
  summary: string;
  before?: unknown;
  after?: unknown;
  refId?: string | null;
}

/** The insert, not yet run, so a caller can batch it with the write it records. */
export function auditInsert(entry: AuditEntry) {
  return getDb().insert(marketAuditLog).values({
    marketId: entry.marketId,
    actorId: entry.actorId,
    kind: entry.kind,
    summary: entry.summary.slice(0, 300),
    before: entry.before ?? null,
    after: entry.after ?? null,
    refId: entry.refId ?? null,
  });
}

/** Records one entry. Never fails the caller: the change already happened. */
export async function recordAudit(entry: AuditEntry): Promise<void> {
  try {
    await auditInsert(entry);
  } catch (error) {
    console.error('Audit entry not recorded:', error);
  }
}
