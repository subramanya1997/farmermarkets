/**
 * Market seasons (src/lib/seasons.ts): a market's selling year, with its own
 * application window, application questions and accepted product categories.
 * Kept in its own module and re-exported from schema.ts. It imports nothing
 * from schema.ts, so `vendor_applications.season_id` can point here.
 */
import type { PublishedForm, SeasonOffer } from '../lib/seasonOffer';
import { integer, boolean, date, index, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

/** `current`: the season on the public page. `upcoming`: the next one, open for applications early. */
export const marketSeasonStatus = pgEnum('market_season_status', ['upcoming', 'current', 'past']);

export const marketSeasons = pgTable(
  'market_seasons',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The dataset's market id, not a foreign key (see the note above `market_managers`). */
    marketId: text('market_id').notNull(),
    name: text('name').notNull(),
    startsOn: date('starts_on'),
    endsOn: date('ends_on'),
    /** Null: no limit on that side of the application window. */
    applicationsOpenOn: date('applications_open_on'),
    applicationsCloseOn: date('applications_close_on'),
    status: marketSeasonStatus('status').notNull().default('current'),
    /** `SeasonQuestion[]` (src/lib/seasonRules.ts); null until the organizer edits the starter form. */
    questions: jsonb('questions'),
    /** `SeasonCategories` (src/lib/seasonRules.ts): which product categories are taken, and caps. */
    categories: jsonb('categories').notNull().default({}),
    /** True once last season's vendors were emailed that this season is open. */
    returningInvited: boolean('returning_invited').notNull().default(false),
    // Legacy forms stay live until the organizer explicitly publishes a configuration.
    legacy: boolean('legacy_form').notNull().default(true),
    offerDraft: jsonb('offer_draft').$type<SeasonOffer>(),
    publishedForm: jsonb('published_form').$type<PublishedForm>(),
    formVersion: integer('form_version').notNull().default(0),
    paused: boolean('intake_paused').notNull().default(false),
    createdBy: text('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('market_seasons_market_idx').on(t.marketId),
    // One season on the public page, and at most one being prepared, per market.
    uniqueIndex('market_seasons_current_idx').on(t.marketId).where(sql`${t.status} = 'current'`),
    uniqueIndex('market_seasons_upcoming_idx').on(t.marketId).where(sql`${t.status} = 'upcoming'`),
  ],
);
