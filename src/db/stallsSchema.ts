import { sql } from 'drizzle-orm';
import { check, date, index, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { user, vendors } from './schema';

/* ------------------------------------------------------------------ *
 * Stalls, stall assignments and market-day attendance (src/lib/stalls.ts)
 *
 * `market_id` is the canonical dataset id, not a foreign key (see the note
 * above `market_managers` in ./schema.ts). Nothing here depends on a seasons
 * table: assignments are keyed by market and weekday (the default that
 * repeats) or market and calendar day (a one-day change).
 * ------------------------------------------------------------------ */

/**
 * One market's stall layout, as a single document so a save is one atomic
 * write: `{ rows: [{ id, name, stalls: [{ id, label, width, depth, features,
 * note }], map?: { lat, lon, bearing } }] }` (src/lib/stallRules.ts). Stall
 * ids are stable across edits, which is what assignments point at.
 */
export const marketStallLayouts = pgTable('market_stall_layouts', {
  marketId: text('market_id').primaryKey(),
  layout: jsonb('layout').notNull().default({ rows: [] }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: text('updated_by'),
});

/**
 * Who stands where. A row with `weekday` is the default for every market day
 * on that weekday; a row with `day` changes one calendar day only, and a null
 * `vendor_id` there means "this stall is empty that day". Exactly one of the
 * two is set. `resolveDay` in src/lib/stallRules.ts turns both into the plan
 * for a given day.
 */
export const stallAssignments = pgTable(
  'stall_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    marketId: text('market_id').notNull(),
    stallId: text('stall_id').notNull(),
    vendorId: uuid('vendor_id').references(() => vendors.id, { onDelete: 'cascade' }),
    /** Weekday code ('saturday') for a repeating default. */
    weekday: text('weekday'),
    /** Calendar day for a one-day change. */
    day: date('day', { mode: 'string' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    updatedBy: text('updated_by'),
  },
  (t) => [
    uniqueIndex('stall_assignments_weekday_stall_idx').on(t.marketId, t.weekday, t.stallId).where(sql`${t.weekday} is not null`),
    uniqueIndex('stall_assignments_day_stall_idx').on(t.marketId, t.day, t.stallId).where(sql`${t.day} is not null`),
    index('stall_assignments_vendor_idx').on(t.vendorId),
    check('stall_assignments_scope_check', sql`(${t.weekday} is null) <> (${t.day} is null)`),
  ],
);

/**
 * One vendor at one market on one calendar day: what the vendor said ahead
 * of time and what the organizer saw on the day. Rows are never deleted by
 * the app, so they are the attendance log; a no-show is a row the organizer
 * marked `absent` that the vendor had not called off.
 */
export const marketAttendance = pgTable(
  'market_attendance',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    marketId: text('market_id').notNull(),
    vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
    day: date('day', { mode: 'string' }).notNull(),
    /** 'coming' or 'not_coming', set by the vendor; null means they did not say. */
    vendorStatus: text('vendor_status'),
    vendorNote: text('vendor_note'),
    vendorUpdatedAt: timestamp('vendor_updated_at', { withTimezone: true }),
    /** 'present' or 'absent', set by the organizer on the day; null until checked. */
    checkIn: text('check_in'),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
    checkedBy: text('checked_by').references(() => user.id, { onDelete: 'set null' }),
    /** The stall label at check-in, kept so the log still reads after a layout change. */
    stallLabel: text('stall_label'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('market_attendance_market_vendor_day_idx').on(t.marketId, t.vendorId, t.day),
    index('market_attendance_market_day_idx').on(t.marketId, t.day),
    index('market_attendance_vendor_idx').on(t.vendorId),
  ],
);
