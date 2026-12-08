/**
 * Sales reporting and the SNAP and token log. Record keeping only: no money
 * moves through the site. Everything is keyed by market id plus calendar day
 * (YYYY-MM-DD, the market's own local day), so it needs no season, stall or
 * attendance table. Amounts are whole cents.
 *
 * Re-exported from ./schema.ts, which is the file drizzle-kit and `getDb`
 * read. Market ids are the dataset's ids, not foreign keys (see the note
 * above `market_managers` there).
 */
import { pgTable, text, timestamp, jsonb, uuid, index, date, boolean, integer, uniqueIndex } from 'drizzle-orm/pg-core';
import { user, vendors } from './schema';

/**
 * What a market asks its vendors to report. No row means the defaults:
 * reporting on, total only (`readSalesSettings` in src/lib/salesRules.ts).
 */
export const marketSalesSettings = pgTable('market_sales_settings', {
  marketId: text('market_id').primaryKey(),
  enabled: boolean('enabled').notNull().default(true),
  /** Split codes the entry form asks for: cash, card, snap, tokens, incentives. */
  splits: jsonb('splits').notNull().default([]),
  updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One vendor's sales for one market day. Private: readable only by the
 * vendor and the managers of that market (src/lib/marketSales.ts).
 */
export const vendorSalesReports = pgTable(
  'vendor_sales_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
    marketId: text('market_id').notNull(),
    day: date('day', { mode: 'string' }).notNull(),
    /** "I was not there": closes the reminder for that day and counts no sales. */
    absent: boolean('absent').notNull().default(false),
    totalCents: integer('total_cents').notNull().default(0),
    cashCents: integer('cash_cents'),
    cardCents: integer('card_cents'),
    snapCents: integer('snap_cents'),
    tokenCents: integer('token_cents'),
    incentiveCents: integer('incentive_cents'),
    note: text('note'),
    /** 'vendor', or 'organizer' when a manager typed in a paper slip. */
    source: text('source').notNull().default('vendor'),
    enteredBy: text('entered_by').references(() => user.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('vendor_sales_reports_vendor_market_day_idx').on(t.vendorId, t.marketId, t.day),
    index('vendor_sales_reports_market_day_idx').on(t.marketId, t.day),
  ],
);

/**
 * What the market's own booth handed out on a market day, per kind: 'snap'
 * (SNAP/EBT dollars swiped for tokens), 'match' (matching or bonus dollars)
 * or 'card' (debit and credit tokens).
 */
export const marketTokenIssues = pgTable(
  'market_token_issues',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    marketId: text('market_id').notNull(),
    day: date('day', { mode: 'string' }).notNull(),
    kind: text('kind').notNull(),
    issuedCents: integer('issued_cents').notNull().default(0),
    /** How many shoppers used the booth; funders ask for it. */
    transactions: integer('transactions'),
    updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('market_token_issues_market_day_kind_idx').on(t.marketId, t.day, t.kind)],
);

/**
 * Tokens a vendor turned back in on a market day. `vendor_id` is null for a
 * vendor who has no account here; `vendor_name` always holds the name, so the
 * record outlives a deleted account.
 */
export const marketTokenRedemptions = pgTable(
  'market_token_redemptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    marketId: text('market_id').notNull(),
    day: date('day', { mode: 'string' }).notNull(),
    kind: text('kind').notNull(),
    vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'set null' }),
    vendorName: text('vendor_name').notNull(),
    redeemedCents: integer('redeemed_cents').notNull().default(0),
    updatedBy: text('updated_by').references(() => user.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('market_token_redemptions_market_day_idx').on(t.marketId, t.day)],
);
