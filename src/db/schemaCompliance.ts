/**
 * Vendor paperwork beyond the checklist itself (src/lib/compliance.ts):
 * the earlier copies of a document a vendor replaced, an organizer's "send
 * me a new copy" requests, and a log that keeps the expiry reminders from
 * ever going out twice.
 *
 * The rules a market sets (who needs which document, whether it needs an
 * expiry date) live on the checklist items in `market_vendor_checklists`;
 * see `checklistItemSchema` in src/lib/vendorProfile.ts.
 */
import { date, index, integer, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { vendorApplications, vendorDocuments } from './schema';

/**
 * A file a document used to be. Replacing a document keeps its row (and so
 * every market it is attached to) and moves the old file here.
 */
export const vendorDocumentVersions = pgTable(
  'vendor_document_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    documentId: uuid('document_id').notNull().references(() => vendorDocuments.id, { onDelete: 'cascade' }),
    pathname: text('pathname').notNull(),
    contentType: text('content_type').notNull(),
    size: integer('size').notNull(),
    expiresOn: date('expires_on'),
    /** When this copy was first uploaded. */
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull(),
    replacedAt: timestamp('replaced_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('vendor_document_versions_document_idx').on(t.documentId), uniqueIndex('vendor_document_versions_pathname_idx').on(t.pathname)],
);

/**
 * A market asked a vendor for a new copy of one checklist item. Open while
 * `asked_at` is later than the document the vendor last sent for the item.
 */
export const vendorDocumentRequests = pgTable(
  'vendor_document_requests',
  {
    applicationId: uuid('application_id').notNull().references(() => vendorApplications.id, { onDelete: 'cascade' }),
    requirementKey: text('requirement_key').notNull(),
    askedBy: text('asked_by').notNull(),
    askedAt: timestamp('asked_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.applicationId, t.requirementKey] })],
);

/**
 * One row per reminder sent, claimed before the email goes out. `kind` is
 * 'expiry-30', 'expiry-7', 'expiry-0' (subject: a document id, period: its
 * expiry date) or 'digest' (subject: a market id or 'admin', period: the
 * ISO week). The primary key is what makes a re-run send nothing twice.
 */
export const complianceReminders = pgTable(
  'compliance_reminders',
  {
    kind: text('kind').notNull(),
    subjectId: text('subject_id').notNull(),
    period: text('period').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.subjectId, t.period] })],
);
