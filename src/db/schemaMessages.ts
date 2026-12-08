/* ------------------------------------------------------------------ *
 * Organizer messages to vendors (src/lib/marketMessages.ts)
 *
 * A market's organizer writes one message and it goes to a group of the
 * vendors who applied to that market. One row per message, one row per
 * vendor it was addressed to. The recipient row is both the delivery
 * record (the email provider's webhooks move its status along) and the
 * vendor's copy, shown in their dashboard whether or not an email went out.
 * ------------------------------------------------------------------ */
import { index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { vendors } from './schema';

export const marketMessages = pgTable(
  'market_messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The dataset's market id, not a foreign key (see the note above `market_managers`). */
    marketId: text('market_id').notNull(),
    /** Kept on the row so history still reads well if the market is renamed or leaves the dataset. */
    marketName: text('market_name').notNull(),
    /** How it was delivered: 'email' today, 'sms' later (src/lib/messageChannels.ts). */
    channel: text('channel').notNull().default('email'),
    /** The starter it was written from ('weather-closed', ...), or 'custom'. */
    kind: text('kind').notNull().default('custom'),
    subject: text('subject').notNull(),
    /** Plain text. Blank lines make paragraphs. Never HTML. */
    body: text('body').notNull(),
    /** The `MessageAudience` that was picked (src/lib/messageRules.ts). */
    audience: jsonb('audience').notNull(),
    /** The audience in words, as shown at send time: "Approved vendors". */
    audienceLabel: text('audience_label').notNull(),
    /** Where vendors' replies go: the sender's own email. */
    replyTo: text('reply_to').notNull(),
    sentBy: text('sent_by').notNull(),
    /** 'organizer' or 'admin'. */
    sentByRole: text('sent_by_role').notNull().default('organizer'),
    /** Everyone the message was addressed to, emailed or not. */
    recipientCount: integer('recipient_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('market_messages_market_created_idx').on(t.marketId, t.createdAt), index('market_messages_created_idx').on(t.createdAt)],
);

export const marketMessageRecipients = pgTable(
  'market_message_recipients',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    messageId: uuid('message_id').notNull().references(() => marketMessages.id, { onDelete: 'cascade' }),
    vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
    /** Repeated from the message so a vendor's inbox and opt-outs need no join. */
    marketId: text('market_id').notNull(),
    channel: text('channel').notNull().default('email'),
    /** The email address (or, later, phone number) it went to. Null when nothing was sent. */
    address: text('address'),
    /** The provider's id for this delivery; webhooks find the row by it. */
    providerId: text('provider_id'),
    /** 'queued', 'sent', 'delivered', 'opened', 'bounced', 'failed' or 'not_emailed' (src/lib/messageRules.ts). */
    status: text('status').notNull().default('queued'),
    /** Why it bounced or failed, or why no email went out ('opted_out', 'no_email'). */
    detail: text('detail'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    openedAt: timestamp('opened_at', { withTimezone: true }),
    bouncedAt: timestamp('bounced_at', { withTimezone: true }),
    /** The vendor marked the email as spam; they are opted out of this market's email from then on. */
    complainedAt: timestamp('complained_at', { withTimezone: true }),
    /** When the vendor opened it in their dashboard. */
    readAt: timestamp('read_at', { withTimezone: true }),
    /** In the email's "Stop emails from this market" link. */
    unsubscribeToken: text('unsubscribe_token').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('market_message_recipients_message_vendor_idx').on(t.messageId, t.vendorId),
    uniqueIndex('market_message_recipients_token_idx').on(t.unsubscribeToken),
    index('market_message_recipients_provider_idx').on(t.providerId),
    index('market_message_recipients_vendor_idx').on(t.vendorId, t.createdAt),
  ],
);

/** A vendor who asked for no more email from one market. They still see its messages in their dashboard. */
export const marketMessageOptOuts = pgTable(
  'market_message_opt_outs',
  {
    vendorId: uuid('vendor_id').notNull().references(() => vendors.id, { onDelete: 'cascade' }),
    marketId: text('market_id').notNull(),
    /** 'link' (the email's link), 'settings' (their dashboard) or 'complaint' (marked as spam). */
    source: text('source').notNull().default('settings'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.vendorId, t.marketId] })],
);

/** Admin controls for one market's sending. No row means the defaults. */
export const marketMessageSettings = pgTable('market_message_settings', {
  marketId: text('market_id').primaryKey(),
  /** Set while an admin has paused this market's sending. */
  suspendedAt: timestamp('suspended_at', { withTimezone: true }),
  suspendedBy: text('suspended_by'),
  suspendedReason: text('suspended_reason'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
