/**
 * Teams, self-serve publishing, roster import, setup checklist and the
 * notification bell. Re-exported from ./schema.ts, which also carries the one
 * column this area adds to an existing table (`market_managers.role`).
 *
 * As everywhere else, `market_id` is the dataset's id and not a foreign key.
 */
import { sql } from 'drizzle-orm';
import { boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

/**
 * An owner asking someone to join a market's team (src/lib/teams.ts). The
 * invited person signs in with the invited email and accepts; only then does a
 * `market_managers` row exist. `status`: pending, accepted, declined, revoked.
 */
export const marketTeamInvites = pgTable(
  'market_team_invites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    marketId: text('market_id').notNull(),
    /** Lower-cased and trimmed. */
    email: text('email').notNull(),
    /** 'owner', 'manager' or 'helper' (src/lib/marketAccess.ts). */
    role: text('role').notNull().default('helper'),
    /** Account id of the owner who sent it. */
    invitedBy: text('invited_by').notNull(),
    status: text('status').notNull().default('pending'),
    sendCount: integer('send_count').notNull().default(1),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }).notNull().defaultNow(),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
    /** Account id that accepted. */
    acceptedBy: text('accepted_by'),
  },
  (t) => [
    index('market_team_invites_market_idx').on(t.marketId),
    index('market_team_invites_email_idx').on(t.email),
    // One open invite per market and address.
    uniqueIndex('market_team_invites_open_idx').on(t.marketId, t.email).where(sql`status = 'pending'`),
  ],
);

/**
 * Per-market switches (src/lib/marketSettings.ts). No row means the defaults:
 * a claimed market publishes its own edits, and the setup checklist shows.
 */
export const marketSettings = pgTable('market_settings', {
  marketId: text('market_id').primaryKey(),
  /** Set by an admin: this market's edits and photos wait for review again. */
  reviewRequired: boolean('review_required').notNull().default(false),
  setupDismissedAt: timestamp('setup_dismissed_at', { withTimezone: true }),
  setupListingCheckedAt: timestamp('setup_listing_checked_at', { withTimezone: true }),
  setupLinkSharedAt: timestamp('setup_link_shared_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: text('updated_by'),
});

/**
 * Everything a market's team published without review, with what was there
 * before, so an admin can read it and undo it (src/lib/marketAudit.ts).
 * `kind`: listing, photo_added, photo_removed, update_posted, update_edited.
 */
export const marketAuditLog = pgTable(
  'market_audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    marketId: text('market_id').notNull(),
    actorId: text('actor_id').notNull(),
    kind: text('kind').notNull(),
    summary: text('summary').notNull(),
    /** What was live before; shape depends on `kind`. */
    before: jsonb('before'),
    after: jsonb('after'),
    /** The photo, update or change request this is about. */
    refId: text('ref_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    revertedAt: timestamp('reverted_at', { withTimezone: true }),
    revertedBy: text('reverted_by'),
  },
  (t) => [index('market_audit_log_created_idx').on(t.createdAt), index('market_audit_log_market_idx').on(t.marketId)],
);

/**
 * A vendor from the organizer's own roster, invited to join the market here
 * (src/lib/rosterInvites.ts). No account or vendor row is made until the
 * vendor opens the emailed link and accepts. `status`: invited, accepted,
 * cancelled.
 */
export const marketVendorInvites = pgTable(
  'market_vendor_invites',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    marketId: text('market_id').notNull(),
    /** Pin new invitations to the season that was open when sent. */
    seasonId: uuid('season_id'),
    /** Lower-cased and trimmed. */
    email: text('email').notNull(),
    businessName: text('business_name').notNull().default(''),
    /** Broad product codes guessed from the roster (PRODUCT_CODES). */
    products: jsonb('products').notNull().default([]),
    /** Other roster columns the organizer kept, `{ label: value }`. */
    details: jsonb('details').notNull().default({}),
    /** SHA-256 of the link token; the token itself is only in the email. */
    tokenHash: text('token_hash').notNull(),
    invitedBy: text('invited_by').notNull(),
    status: text('status').notNull().default('invited'),
    sendCount: integer('send_count').notNull().default(0),
    lastSentAt: timestamp('last_sent_at', { withTimezone: true }),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    acceptedUserId: text('accepted_user_id'),
    /** The vendor and application the acceptance created or found. */
    vendorId: uuid('vendor_id'),
    applicationId: uuid('application_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('market_vendor_invites_market_email_idx').on(t.marketId, t.email),
    uniqueIndex('market_vendor_invites_token_idx').on(t.tokenHash),
    index('market_vendor_invites_application_idx').on(t.applicationId),
  ],
);

/** The bell: things that need an account's attention (src/lib/notify.ts). */
export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** `user.id`. Not a foreign key so this module stays free of ./schema. */
    userId: text('user_id').notNull(),
    /** A short code such as 'application_new'; see NotificationKind. */
    kind: text('kind').notNull(),
    title: text('title').notNull(),
    body: text('body'),
    /** Set only for notifications delivered once, even after they are read. */
    deliveryKey: text('delivery_key'),
    /** Same-site path the notification opens. */
    href: text('href').notNull(),
    marketId: text('market_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    readAt: timestamp('read_at', { withTimezone: true }),
  },
  (t) => [
    index('notifications_user_created_idx').on(t.userId, t.createdAt),
    uniqueIndex('notifications_delivery_idx').on(t.userId, t.deliveryKey).where(sql`${t.deliveryKey} is not null`),
  ],
);
