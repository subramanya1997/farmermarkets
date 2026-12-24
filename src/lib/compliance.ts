/**
 * Vendor paperwork: the rules a market sets by product, the organizer's
 * compliance board, "send me a new copy", the vendor's list of what each
 * market still needs, replacing a document while keeping the old copies,
 * and the expiry reminders.
 *
 * The rules themselves are checklist items (`market_vendor_checklists`),
 * saved through `saveChecklist` in src/lib/vendors.ts so the application
 * form, the organizer desk and the admin screens all read the same thing.
 * How a requirement stands is decided by the pure functions in
 * src/lib/complianceRules.ts; this module loads the rows and acts.
 *
 * As in src/lib/vendors.ts, every function that takes ids from a form loads
 * rows by id AND owner (or managed market), never by id alone.
 */
import 'server-only';
import { and, eq, gte, inArray, isNotNull, isNull, lte, or } from 'drizzle-orm';
import { head } from '@vercel/blob';
import { dbSchema, getDb } from '@/db';
import type { FarmerMarket } from '@/app/api/markets/data';
import { canReviewApplications, organizerIntake } from './applicationAccess';
import { managersFor, type SessionUser } from './organizer';
import { adminEmails, sendOrganizerEmail } from './organizerEmails';
import { absoluteUrl } from './site';
import {
  attachApplicationDocument,
  checklistsFor,
  deskVendor,
  documentPathPrefix,
  documentsEnabled,
  documentsToken,
  fileInFolder,
  getChecklist,
  getVendorForUser,
  marketsByStoredId,
  saveChecklist,
  updateDocument,
  vendorProducts,
  type MarketRef,
  type VendorActionResult,
  type VendorRow,
} from './vendors';
import { inLiveSeason } from './seasonsSql';
import {
  DOCUMENT_CONTENT_TYPES,
  MAX_DOCUMENT_BYTES,
  documentDetailsSchema,
  readVendorDraft,
  readVendorProfile,
  type ChecklistItem,
  type MarketChecklist,
} from './vendorProfile';
import {
  COMPLIANCE_BUCKETS,
  RULE_PRESETS,
  checklistForProducts,
  expiryPhrase,
  expiryReminderKind,
  isoWeek,
  needsVendor,
  presetItem,
  requirementState,
  vendorBuckets,
  type ComplianceBucket,
  type RequirementState,
} from './complianceRules';
import { expiryReminderEmail, paperworkDigestEmail, paperworkRequestEmail, type DigestMarket, type ExpiringDocument } from './complianceEmails';

const {
  user: userTable,
  vendors,
  vendorApplications,
  vendorDocuments,
  vendorDocumentSubmissions,
  vendorDocumentVersions,
  vendorDocumentRequests,
  complianceReminders,
} = dbSchema;

type ApplicationRow = typeof vendorApplications.$inferSelect;

const UUID = /^[0-9a-f-]{36}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
/** A vendor is not asked for the same document twice inside this window. */
const ASK_AGAIN_MS = DAY_MS;

export function todayUtc(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/* ------------------------------------------------------------------ *
 * How every requirement of a set of applications stands
 * ------------------------------------------------------------------ */

export interface PaperworkLine {
  item: ChecklistItem;
  state: RequirementState;
  /** When the market last asked for a new copy. */
  askedAt: Date | null;
  submission: {
    id: string;
    documentId: string;
    documentLabel: string;
    status: 'pending' | 'approved' | 'rejected';
    note: string | null;
    expiresOn: string | null;
    sentAt: Date;
  } | null;
}

/** The lines for each application, keyed by application id: only active rules that apply to what the vendor sells. */
async function paperworkLines(
  rows: readonly { application: ApplicationRow; vendor: VendorRow }[],
  checklists: ReadonlyMap<string, MarketChecklist>,
  today: string,
): Promise<Map<string, PaperworkLine[]>> {
  const result = new Map<string, PaperworkLine[]>();
  if (rows.length === 0) return result;
  const db = getDb();
  const ids = rows.map((row) => row.application.id);
  const [submissions, requests] = await Promise.all([
    db
      .select({ submission: vendorDocumentSubmissions, label: vendorDocuments.label, expiresOn: vendorDocuments.expiresOn })
      .from(vendorDocumentSubmissions)
      .innerJoin(vendorDocuments, eq(vendorDocuments.id, vendorDocumentSubmissions.documentId))
      .where(inArray(vendorDocumentSubmissions.applicationId, ids)),
    db.select().from(vendorDocumentRequests).where(inArray(vendorDocumentRequests.applicationId, ids)),
  ]);
  const key = (applicationId: string, requirementKey: string) => `${applicationId}:${requirementKey}`;
  const sent = new Map(submissions.map((row) => [key(row.submission.applicationId, row.submission.requirementKey), row]));
  const asked = new Map(requests.map((row) => [key(row.applicationId, row.requirementKey), row.askedAt]));
  for (const { application, vendor } of rows) {
    const checklist = checklists.get(application.marketId);
    const items = checklist ? checklistForProducts(checklist, application.business?.products ?? vendorProducts(vendor)).items.filter((item) => !item.archived) : [];
    result.set(
      application.id,
      items.map((item) => {
        const row = sent.get(key(application.id, item.id));
        const askedAt = asked.get(key(application.id, item.id)) ?? null;
        const submission = row
          ? {
              id: row.submission.id,
              documentId: row.submission.documentId,
              documentLabel: row.label,
              status: row.submission.status,
              note: row.submission.note,
              expiresOn: row.expiresOn,
              sentAt: row.submission.createdAt,
            }
          : null;
        return { item, state: requirementState(item, submission, today, askedAt), askedAt, submission };
      }),
    );
  }
  return result;
}

/* ------------------------------------------------------------------ *
 * The organizer's board
 * ------------------------------------------------------------------ */

export interface BoardLine {
  key: string;
  label: string;
  state: RequirementState;
  expiresOn: string | null;
  /** ISO time the market last asked for a new copy. */
  askedAt: string | null;
  documentId: string | null;
}

export interface BoardVendor {
  applicationId: string;
  vendorId: string;
  name: string;
  products: string[];
  coverUrl?: string;
  /** Approved at the market (on the roster); false while the application waits. */
  listed: boolean;
  /** Every bucket the vendor has something in, worst first. */
  buckets: ComplianceBucket[];
  lines: BoardLine[];
  /** Lines the vendor has to act on that were not asked for in the last day. */
  askable: number;
}

export interface ComplianceBoard {
  /** Rules the market has turned on. */
  rules: number;
  vendors: BoardVendor[];
  /** Vendors per bucket; a vendor with several problems counts in each. */
  counts: Record<ComplianceBucket, number>;
}

async function buildBoard(market: FarmerMarket, today = todayUtc()): Promise<ComplianceBoard> {
  const db = getDb();
  const [checklist, rows] = await Promise.all([
    getChecklist(market.id),
    db
      .select({ application: vendorApplications, vendor: vendors })
      .from(vendorApplications)
      .innerJoin(vendors, eq(vendors.id, vendorApplications.vendorId))
      .where(and(
        eq(vendorApplications.marketId, market.id), inArray(vendorApplications.status, ['pending', 'approved']), inLiveSeason(),
        isNull(vendors.suspendedAt),
        or(isNotNull(vendorApplications.business), isNotNull(vendors.profile)),
      )),
  ]);
  const lines = await paperworkLines(rows, new Map([[market.id, checklist]]), today);
  const now = Date.now();
  const boardVendors = rows.map(({ application, vendor }): BoardVendor => {
    const profile = application.business ?? readVendorProfile(vendor.profile) ?? readVendorDraft(null);
    const mine = lines.get(application.id) ?? [];
    return {
      applicationId: application.id,
      vendorId: vendor.id,
      name: profile.name || vendor.name || 'Unnamed vendor',
      products: profile.products,
      coverUrl: profile.photos[0]?.url,
      listed: application.status === 'approved',
      buckets: vendorBuckets(mine.map((line) => line.state)),
      lines: mine.map((line) => ({
        key: line.item.id,
        label: line.item.label,
        state: line.state,
        expiresOn: line.submission?.expiresOn ?? null,
        askedAt: line.askedAt?.toISOString() ?? null,
        documentId: line.submission?.documentId ?? null,
      })),
      askable: mine.filter((line) => needsVendor(line.state) && !(line.askedAt && now - line.askedAt.getTime() < ASK_AGAIN_MS)).length,
    };
  });
  const rank = (vendor: BoardVendor) => COMPLIANCE_BUCKETS.indexOf(vendor.buckets[0]);
  boardVendors.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const counts = Object.fromEntries(COMPLIANCE_BUCKETS.map((bucket) => [bucket, boardVendors.filter((vendor) => vendor.buckets.includes(bucket)).length])) as Record<
    ComplianceBucket,
    number
  >;
  return { rules: checklist.items.filter((item) => !item.archived).length, vendors: boardVendors, counts };
}

/** Every vendor at the market by paperwork status. Null when the account does not manage it. */
export async function complianceBoard(user: SessionUser, market: FarmerMarket): Promise<ComplianceBoard | null> {
  if (!(await canReviewApplications(user, market.id))) return null;
  return buildBoard(market);
}

const REASONS: Partial<Record<RequirementState, string>> = {
  missing: 'they do not have it yet',
  sent_back: 'the one you sent was not accepted',
  asked: 'they need a new copy',
  needs_date: 'it needs the date it is good through',
};

function reasonFor(line: PaperworkLine, today: string): string {
  if (line.state === 'expired' && line.submission?.expiresOn) return `the one on file expired ${expiryPhrase(line.submission.expiresOn, today)}`;
  if (line.state === 'expiring' && line.submission?.expiresOn) return `the one on file expires ${expiryPhrase(line.submission.expiresOn, today)}`;
  return REASONS[line.state] ?? 'they need a new copy';
}

/**
 * One tap on the board: email the vendor about everything they owe this
 * market (missing, expired, expiring, sent back) and note that the market
 * asked. A second tap inside a day sends nothing.
 */
export async function askForDocuments(user: SessionUser, market: FarmerMarket, applicationId: string): Promise<VendorActionResult> {
  if (!UUID.test(applicationId)) return { ok: false, error: 'Unknown vendor.' };
  if (!(await canReviewApplications(user, market.id))) return { ok: false, error: 'You do not manage this market.' };
  const db = getDb();
  const [row] = await db
    .select({ application: vendorApplications, vendor: vendors, email: userTable.email })
    .from(vendorApplications)
    .innerJoin(vendors, eq(vendors.id, vendorApplications.vendorId))
    .innerJoin(userTable, eq(userTable.id, vendors.userId))
    .where(and(eq(vendorApplications.id, applicationId), eq(vendorApplications.marketId, market.id), inLiveSeason()))
    .limit(1);
  if (!row || (row.application.status !== 'pending' && row.application.status !== 'approved')) return { ok: false, error: 'Unknown vendor.' };
  if (row.vendor.suspendedAt || (!row.vendor.profile && !row.application.business)) return { ok: false, error: 'Unknown vendor.' };
  const today = todayUtc();
  const lines = (await paperworkLines([row], new Map([[market.id, await getChecklist(market.id)]]), today)).get(applicationId) ?? [];
  const owed = lines.filter((line) => needsVendor(line.state));
  if (owed.length === 0) return { ok: false, error: 'This vendor has nothing outstanding. Reload the page.' };
  const now = new Date();
  const fresh = owed.filter((line) => !(line.askedAt && now.getTime() - line.askedAt.getTime() < ASK_AGAIN_MS));
  if (fresh.length === 0) return { ok: true, message: 'You already asked today. We will not email them twice.' };
  const sent = await sendOrganizerEmail(
    row.email,
    paperworkRequestEmail({ marketName: market.name, items: fresh.map((line) => ({ label: line.item.label, reason: reasonFor(line, today) })) }),
  );
  if (!sent) return { ok: false, error: 'The email could not be sent. Try again in a moment.' };
  const upserts = fresh.map((line) =>
    db
      .insert(vendorDocumentRequests)
      .values({ applicationId, requirementKey: line.item.id, askedBy: user.id, askedAt: now })
      .onConflictDoUpdate({
        target: [vendorDocumentRequests.applicationId, vendorDocumentRequests.requirementKey],
        set: { askedBy: user.id, askedAt: now },
      }),
  );
  await db.batch(upserts as [(typeof upserts)[number], ...(typeof upserts)[number][]]);
  return { ok: true, message: `Asked. We emailed them about ${fresh.length === 1 ? fresh[0].item.label : `${fresh.length} documents`}.` };
}

/* ------------------------------------------------------------------ *
 * Rules: turned on from the library, or written by hand
 * ------------------------------------------------------------------ */

/** Save the market's rules, keeping its application settings as they are. */
export async function saveRules(user: SessionUser, market: FarmerMarket, items: unknown): Promise<VendorActionResult> {
  if (!(await canReviewApplications(user, market.id))) return { ok: false, error: 'You do not manage this market.' };
  const current = await getChecklist(market.id);
  const result = await saveChecklist(user, market, { items, settings: { accepting: current.settings.accepting, intro: current.settings.intro ?? '' } });
  return result.ok ? { ok: true, message: 'Rules saved.' } : result;
}

/** One tap in the library: turn a common rule on with its defaults, or off. */
export async function setPresetRule(user: SessionUser, market: FarmerMarket, presetId: string, on: boolean): Promise<VendorActionResult> {
  const preset = RULE_PRESETS.find((entry) => entry.id === presetId);
  if (!preset) return { ok: false, error: 'Unknown rule.' };
  if (!(await canReviewApplications(user, market.id))) return { ok: false, error: 'You do not manage this market.' };
  const current = await getChecklist(market.id);
  const active = current.items.filter((item) => !item.archived);
  const has = active.some((item) => item.id === presetId);
  if (has === on) return { ok: true };
  const items = on ? [...active, presetItem(preset)] : active.filter((item) => item.id !== presetId);
  const result = await saveChecklist(user, market, { items, settings: { accepting: current.settings.accepting, intro: current.settings.intro ?? '' } });
  if (!result.ok) return result;
  return { ok: true, message: on ? `${preset.label} is on.` : `${preset.label} is off.` };
}

/* ------------------------------------------------------------------ *
 * The vendor's side: what each market still needs
 * ------------------------------------------------------------------ */

export interface NeedDocument {
  id: string;
  label: string;
  expiresOn: string | null;
}

export interface VendorNeedItem {
  key: string;
  label: string;
  description?: string;
  state: RequirementState;
  needsExpiry: boolean;
  /** The market's note when it sent the document back. */
  note: string | null;
  /** What is attached now, if anything. */
  document: NeedDocument | null;
  /** Documents already in the locker that fit: one tap sends one. */
  suggestions: NeedDocument[];
}

export interface VendorNeedMarket {
  market: MarketRef;
  applicationId: string;
  listed: boolean;
  items: VendorNeedItem[];
  /** Sent and waiting for the market, and already good. */
  waiting: number;
  good: number;
}

export interface VendorNeeds {
  markets: VendorNeedMarket[];
  /** Things the vendor has to do, across markets. */
  total: number;
}

function sameLabel(a: string, b: string): boolean {
  const clean = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return clean(a) === clean(b);
}

async function openApplications(vendor: VendorRow) {
  const rows = await getDb()
    .select()
    .from(vendorApplications)
    .where(and(eq(vendorApplications.vendorId, vendor.id), inArray(vendorApplications.status, ['pending', 'approved']), inLiveSeason()));
  const [markets, checklists] = await Promise.all([marketsByStoredId(rows.map((row) => row.marketId)), checklistsFor(rows.map((row) => row.marketId))]);
  return { rows, markets, checklists };
}

/** What every market the vendor is at (or applied to) still needs from them. Creates nothing. */
export async function vendorNeeds(user: SessionUser): Promise<VendorNeeds> {
  const vendor = await deskVendor(user);
  if (!vendor || vendor.userId !== user.id) return { markets: [], total: 0 };
  const today = todayUtc();
  const db = getDb();
  const [{ rows, markets, checklists }, documents, history] = await Promise.all([
    openApplications(vendor),
    db.select().from(vendorDocuments).where(eq(vendorDocuments.vendorId, vendor.id)),
    // Which rule each document was ever sent for, at any market: the best hint for "this one fits".
    db
      .select({ documentId: vendorDocumentSubmissions.documentId, requirementKey: vendorDocumentSubmissions.requirementKey })
      .from(vendorDocumentSubmissions)
      .innerJoin(vendorApplications, eq(vendorApplications.id, vendorDocumentSubmissions.applicationId))
      .where(eq(vendorApplications.vendorId, vendor.id)),
  ]);
  const lines = await paperworkLines(rows.map((application) => ({ application, vendor })), checklists, today);
  const usedFor = new Map<string, Set<string>>();
  for (const row of history) usedFor.set(row.requirementKey, (usedFor.get(row.requirementKey) ?? new Set()).add(row.documentId));
  const usable = documents.filter((document) => !(document.expiresOn && document.expiresOn < today));

  const result: VendorNeedMarket[] = [];
  for (const application of rows) {
    const market = markets.get(application.marketId);
    if (!market) continue;
    const mine = lines.get(application.id) ?? [];
    const items = mine
      .filter((line) => needsVendor(line.state))
      .map((line): VendorNeedItem => {
        const current = line.submission?.documentId;
        const fits = usable.filter(
          (document) => document.id !== current && (usedFor.get(line.item.id)?.has(document.id) || sameLabel(document.label, line.item.label)),
        );
        return {
          key: line.item.id,
          label: line.item.label,
          description: line.item.description,
          state: line.state,
          needsExpiry: Boolean(line.item.needs_expiry),
          note: line.state === 'sent_back' ? (line.submission?.note ?? null) : null,
          document: line.submission ? { id: line.submission.documentId, label: line.submission.documentLabel, expiresOn: line.submission.expiresOn } : null,
          // A document without a date cannot answer a rule that needs one until the vendor adds it; still offered, the form asks.
          suggestions: fits.slice(0, 3).map((document) => ({ id: document.id, label: document.label, expiresOn: document.expiresOn })),
        };
      });
    result.push({
      market: { id: market.id, slug: market.slug, name: market.name, city: market.city || undefined, state: market.state || undefined },
      applicationId: application.id,
      listed: application.status === 'approved',
      items,
      waiting: mine.filter((line) => line.state === 'waiting').length,
      good: mine.filter((line) => line.state === 'ok').length,
    });
  }
  // Markets that need something first.
  result.sort((a, b) => Number(b.items.length > 0) - Number(a.items.length > 0) || a.market.name.localeCompare(b.market.name));
  return { markets: result, total: result.reduce((sum, entry) => sum + entry.items.length, 0) };
}

const REUSE_STATES: RequirementState[] = ['missing', 'sent_back', 'expired', 'asked'];

/**
 * Send one document for one thing a market asked for, and for the same rule
 * at every other market that is still waiting on it: upload once, reuse
 * everywhere. `expiresOn` sets the document's date first when the form asked
 * for one.
 */
export async function fulfillNeed(
  user: SessionUser,
  market: FarmerMarket,
  requirementKey: string,
  documentId: string,
  expiresOn?: string,
): Promise<VendorActionResult> {
  if (!UUID.test(documentId)) return { ok: false, error: 'Unknown document.' };
  const vendor = await getVendorForUser(user.id);
  if (!vendor) return { ok: false, error: 'Unknown document.' };
  const db = getDb();
  const [document] = await db
    .select()
    .from(vendorDocuments)
    .where(and(eq(vendorDocuments.id, documentId), eq(vendorDocuments.vendorId, vendor.id)))
    .limit(1);
  if (!document) return { ok: false, error: 'That document is no longer in your locker. Pick it again.' };
  const item = checklistForProducts(await getChecklist(market.id), vendorProducts(vendor)).items.find((entry) => entry.id === requirementKey && !entry.archived);
  if (!item) return { ok: false, error: 'The market no longer asks for this document. Reload the page.' };
  const today = todayUtc();
  let expires = document.expiresOn;
  if (expiresOn && expiresOn !== document.expiresOn) {
    const updated = await updateDocument(user, documentId, { label: document.label, expires_on: expiresOn });
    if (!updated.ok) return updated;
    expires = expiresOn;
  }
  if (item.needs_expiry && !expires) return { ok: false, error: 'Pick the month this document is good through.' };
  if (expires && expires < today) return { ok: false, error: 'That document has already expired. Upload the new one.' };

  const first = await attachApplicationDocument(user, market, requirementKey, documentId);
  if (!first.ok) return first;

  // The same rule at the vendor's other markets, where it is still owed.
  const { rows, markets, checklists } = await openApplications(vendor);
  const others = rows.filter((row) => row.marketId !== market.id);
  const lines = await paperworkLines(others.map((application) => ({ application, vendor })), checklists, today);
  let also = 0;
  for (const application of others) {
    const other = markets.get(application.marketId);
    const line = (lines.get(application.id) ?? []).find((entry) => entry.item.id === requirementKey);
    if (!other || !line || !REUSE_STATES.includes(line.state) || line.submission?.documentId === documentId) continue;
    const attached = await attachApplicationDocument(user, other, requirementKey, documentId);
    if (attached.ok) also += 1;
  }
  const more = also === 0 ? '' : also === 1 ? ' and 1 other market that asks for it' : ` and ${also} other markets that ask for it`;
  return { ok: true, message: `Sent to ${market.name}${more}.` };
}

/* ------------------------------------------------------------------ *
 * Replace a document, keep the old copies
 * ------------------------------------------------------------------ */

/**
 * Swap in a new file for a document. The document keeps its id, so every
 * market it is attached to gets the new copy without the vendor attaching
 * anything again; each of those markets reviews it afresh. The old file
 * moves to `vendor_document_versions` and stays readable.
 */
export async function replaceDocument(
  user: SessionUser,
  documentId: string,
  input: { pathname: string; expires_on?: string },
): Promise<VendorActionResult & { markets?: number }> {
  if (!documentsEnabled()) return { ok: false, error: 'Document uploads are not available yet.' };
  if (!UUID.test(documentId)) return { ok: false, error: 'Unknown document.' };
  const vendor = await getVendorForUser(user.id);
  if (!vendor) return { ok: false, error: 'Unknown document.' };
  const db = getDb();
  const [document] = await db
    .select()
    .from(vendorDocuments)
    .where(and(eq(vendorDocuments.id, documentId), eq(vendorDocuments.vendorId, vendor.id)))
    .limit(1);
  if (!document) return { ok: false, error: 'Unknown document.' };
  const details = documentDetailsSchema.safeParse({ label: document.label, expires_on: input.expires_on ?? '' });
  if (!details.success) return { ok: false, error: 'Pick the month the new copy is good through.' };
  const expiresOn = details.data.expires_on ?? null;
  if (expiresOn && expiresOn < todayUtc()) return { ok: false, error: 'That date has already passed. Pick the date on the new copy.' };
  if (input.pathname === document.pathname || !fileInFolder(input.pathname, documentPathPrefix(vendor.id))) {
    return { ok: false, error: 'That upload does not belong to your account.' };
  }
  // What the store itself says about the file, not what the browser claims.
  let stored;
  try {
    stored = await head(input.pathname, { token: documentsToken() });
  } catch {
    return { ok: false, error: 'We could not find that upload. Try uploading it again.' };
  }
  if (stored.pathname !== input.pathname) return { ok: false, error: 'That upload does not belong to your account.' };
  if (!DOCUMENT_CONTENT_TYPES.includes(stored.contentType)) return { ok: false, error: 'Upload a PDF, JPEG or PNG.' };
  if (!Number.isFinite(stored.size) || stored.size <= 0 || stored.size > MAX_DOCUMENT_BYTES) return { ok: false, error: 'That file is too large.' };
  return swapDocumentFile(document, { pathname: stored.pathname, contentType: stored.contentType, size: Math.round(stored.size), expiresOn });
}

/** The database half of a replace, in one batch (the neon-http driver runs a batch as one transaction). */
async function swapDocumentFile(
  document: typeof vendorDocuments.$inferSelect,
  next: { pathname: string; contentType: string; size: number; expiresOn: string | null },
): Promise<VendorActionResult & { markets?: number }> {
  const db = getDb();
  const now = new Date();
  try {
    const [, swapped, reopened] = await db.batch([
      db.insert(vendorDocumentVersions).values({
        documentId: document.id,
        pathname: document.pathname,
        contentType: document.contentType,
        size: document.size,
        expiresOn: document.expiresOn,
        uploadedAt: document.createdAt,
        replacedAt: now,
      }),
      db
        .update(vendorDocuments)
        .set({ pathname: next.pathname, contentType: next.contentType, size: next.size, expiresOn: next.expiresOn, createdAt: now })
        .where(and(eq(vendorDocuments.id, document.id), eq(vendorDocuments.pathname, document.pathname)))
        .returning({ id: vendorDocuments.id }),
      // Every market that had the old copy looks at the new one.
      db
        .update(vendorDocumentSubmissions)
        .set({ status: 'pending', note: null, decidedBy: null, decidedAt: null, createdAt: now })
        .where(eq(vendorDocumentSubmissions.documentId, document.id))
        .returning({ id: vendorDocumentSubmissions.id }),
    ]);
    if (swapped.length === 0) return { ok: false, error: 'This document was just replaced. Reload the page.' };
    const markets = reopened.length;
    return {
      ok: true,
      markets,
      message:
        markets === 0
          ? 'Replaced. The old copy is kept under History.'
          : `Replaced. ${markets === 1 ? 'The market that has it' : `The ${markets} markets that have it`} will look at the new copy.`,
    };
  } catch (error) {
    console.error('Document replace failed:', error);
    return { ok: false, error: 'This document was just replaced. Reload the page.' };
  }
}

export interface DocumentVersionView {
  id: string;
  expiresOn: string | null;
  uploadedAt: Date;
  replacedAt: Date;
}

/** Earlier copies of each of a vendor's documents, newest first, keyed by document id. */
export async function documentHistory(vendorId: string): Promise<Map<string, DocumentVersionView[]>> {
  const rows = await getDb()
    .select({ version: vendorDocumentVersions })
    .from(vendorDocumentVersions)
    .innerJoin(vendorDocuments, eq(vendorDocuments.id, vendorDocumentVersions.documentId))
    .where(eq(vendorDocuments.vendorId, vendorId));
  const result = new Map<string, DocumentVersionView[]>();
  for (const { version } of rows.sort((a, b) => b.version.replacedAt.getTime() - a.version.replacedAt.getTime())) {
    const list = result.get(version.documentId) ?? [];
    list.push({ id: version.id, expiresOn: version.expiresOn, uploadedAt: version.uploadedAt, replacedAt: version.replacedAt });
    result.set(version.documentId, list);
  }
  return result;
}

/** Sharing a current document with a market does not share every older upload in the locker. */
export async function versionForDownload(
  user: SessionUser,
  documentId: string,
  versionId: string,
): Promise<{ pathname: string; contentType: string; label: string } | null> {
  if (!user.emailVerified || !UUID.test(documentId) || !UUID.test(versionId)) return null;
  const [version] = await getDb()
    .select({ pathname: vendorDocumentVersions.pathname, contentType: vendorDocumentVersions.contentType, label: vendorDocuments.label })
    .from(vendorDocumentVersions)
    .innerJoin(vendorDocuments, eq(vendorDocuments.id, vendorDocumentVersions.documentId))
    .innerJoin(vendors, eq(vendors.id, vendorDocuments.vendorId))
    .where(and(eq(vendorDocumentVersions.id, versionId), eq(vendorDocuments.id, documentId), eq(vendors.userId, user.id)))
    .limit(1);
  return version ? { ...version, label: `${version.label} earlier copy` } : null;
}

/* ------------------------------------------------------------------ *
 * Reminders: run once a day by /api/cron/paperwork-reminders
 * ------------------------------------------------------------------ */

/** Claim a reminder. False when it was already sent (or another run holds it). */
async function claim(kind: string, subjectId: string, period: string): Promise<boolean> {
  const rows = await getDb().insert(complianceReminders).values({ kind, subjectId, period }).onConflictDoNothing().returning({ kind: complianceReminders.kind });
  return rows.length > 0;
}

/** Give a claim back when the email did not go out, so the next run tries again. */
async function release(kind: string, subjectId: string, period: string) {
  await getDb()
    .delete(complianceReminders)
    .where(and(eq(complianceReminders.kind, kind), eq(complianceReminders.subjectId, subjectId), eq(complianceReminders.period, period)));
}

export interface ReminderRun {
  today: string;
  /** Vendors emailed about their own documents, and how many documents that covered. */
  vendorEmails: number;
  vendorDocuments: number;
  /** Organizer digests sent (one per market), and whether the admins got one. */
  organizerDigests: number;
  adminDigest: boolean;
  failed: number;
}

/**
 * Email each vendor about documents that just reached 30 days, 7 days or
 * the day they run out. One email per vendor per run. Each (document, kind,
 * expiry date) is claimed in `compliance_reminders` before sending, so a
 * second run the same day, or tomorrow, sends nothing again; a replaced
 * document has a new expiry date and so starts over.
 */
async function sendExpiryReminders(today: string, run: ReminderRun) {
  const db = getDb();
  const due = await db
    .select({ document: vendorDocuments, vendorName: vendors.name, email: userTable.email })
    .from(vendorDocuments)
    .innerJoin(vendors, eq(vendors.id, vendorDocuments.vendorId))
    .innerJoin(userTable, eq(userTable.id, vendors.userId))
    .where(and(gte(vendorDocuments.expiresOn, shiftDay(today, -3)), lte(vendorDocuments.expiresOn, shiftDay(today, 30))));
  if (due.length === 0) return;
  // Which markets hold each document, so the email can name them.
  const held = await db
    .select({ documentId: vendorDocumentSubmissions.documentId, marketId: vendorApplications.marketId })
    .from(vendorDocumentSubmissions)
    .innerJoin(vendorApplications, eq(vendorApplications.id, vendorDocumentSubmissions.applicationId))
    .where(and(inArray(vendorDocumentSubmissions.documentId, due.map((row) => row.document.id)), inArray(vendorApplications.status, ['pending', 'approved']), inLiveSeason()));
  const markets = await marketsByStoredId([...new Set(held.map((row) => row.marketId))]);
  const marketNames = (documentId: string) => [
    ...new Set(held.filter((row) => row.documentId === documentId).flatMap((row) => markets.get(row.marketId)?.name ?? [])),
  ];

  const byVendor = new Map<string, typeof due>();
  for (const row of due) byVendor.set(row.document.vendorId, [...(byVendor.get(row.document.vendorId) ?? []), row]);
  for (const rows of byVendor.values()) {
    const claimed: (ExpiringDocument & { id: string })[] = [];
    for (const { document } of rows) {
      const kind = document.expiresOn ? expiryReminderKind(document.expiresOn, today) : null;
      if (!kind || !document.expiresOn) continue;
      if (await claim(kind, document.id, document.expiresOn)) {
        claimed.push({ id: document.id, label: document.label, expiresOn: document.expiresOn, kind, marketNames: marketNames(document.id) });
      }
    }
    if (claimed.length === 0) continue;
    // Soonest first.
    claimed.sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
    const sent = await sendOrganizerEmail(rows[0].email, expiryReminderEmail({ documents: claimed, today })).catch(() => false);
    if (sent) {
      run.vendorEmails += 1;
      run.vendorDocuments += claimed.length;
    } else {
      run.failed += 1;
      for (const document of claimed) await release(document.kind, document.id, document.expiresOn);
    }
  }
}

function digestFor(market: FarmerMarket, board: ComplianceBoard, today: string): DigestMarket | null {
  const expired: string[] = [];
  const expiring: string[] = [];
  for (const vendor of board.vendors) {
    for (const line of vendor.lines) {
      if (!line.expiresOn) continue;
      if (line.state === 'expired') expired.push(`${vendor.name}: ${line.label} expired ${expiryPhrase(line.expiresOn, today)}`);
      if (line.state === 'expiring') expiring.push(`${vendor.name}: ${line.label} expires ${expiryPhrase(line.expiresOn, today)}`);
    }
  }
  if (expired.length === 0 && expiring.length === 0) return null;
  return {
    marketName: market.name,
    boardUrl: absoluteUrl(`/dashboard/markets/${market.slug}/vendors/paperwork`),
    expired,
    expiring,
    missing: board.counts.missing,
    waiting: board.counts.waiting,
  };
}

/**
 * The weekly digest: each market's organizers hear what has expired and
 * what expires in the next 30 days; markets without an organizer go to the
 * admins in one email. A week with nothing to report sends nothing. Claimed
 * per market per ISO week, so it goes out once however often the job runs.
 */
async function sendDigests(today: string, run: ReminderRun) {
  const db = getDb();
  const week = isoWeek(today);
  const active = await db
    .selectDistinct({ marketId: vendorApplications.marketId })
    .from(vendorApplications)
    .where(and(inArray(vendorApplications.status, ['pending', 'approved']), inLiveSeason()));
  const markets = await marketsByStoredId(active.map((row) => row.marketId));
  const forAdmins: DigestMarket[] = [];
  for (const { marketId } of active) {
    const market = markets.get(marketId);
    // A merged market's applications are read under the id they were stored with, as the desk does.
    if (!market || market.id !== marketId) continue;
    const team = await managersFor(market.id);
    const managers = team.filter(member => member.role === 'owner' || member.role === 'manager');
    // Do not redirect a claimed market's paperwork to admins if the last reviewer left.
    if (!managers.length && (team.length || await organizerIntake(market.id))) continue;
    const digest = digestFor(market, await buildBoard(market, today), today);
    if (!digest) continue;
    if (managers.length === 0) {
      forAdmins.push(digest);
      continue;
    }
    if (!(await claim('digest', market.id, week))) continue;
    const sent = await sendOrganizerEmail(managers.map((manager) => manager.email), paperworkDigestEmail({ markets: [digest], audience: 'organizer' })).catch(() => false);
    if (sent) run.organizerDigests += 1;
    else {
      run.failed += 1;
      await release('digest', market.id, week);
    }
  }
  const admins = adminEmails();
  if (forAdmins.length === 0 || admins.length === 0) return;
  if (!(await claim('digest', 'admin', week))) return;
  const sent = await sendOrganizerEmail(admins, paperworkDigestEmail({ markets: forAdmins, audience: 'admin' })).catch(() => false);
  if (sent) run.adminDigest = true;
  else {
    run.failed += 1;
    await release('digest', 'admin', week);
  }
}

/**
 * The daily job. Vendor reminders every day; the digest on Monday, with
 * Tuesday as a catch-up if Monday's run was missed (`digest: 'force'` sends
 * it on any day, still once per week). Safe to run as often as you like.
 */
export async function runPaperworkReminders(options: { today?: string; digest?: 'auto' | 'force' | 'skip' } = {}): Promise<ReminderRun> {
  const today = options.today ?? todayUtc();
  const run: ReminderRun = { today, vendorEmails: 0, vendorDocuments: 0, organizerDigests: 0, adminDigest: false, failed: 0 };
  await sendExpiryReminders(today, run);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const mode = options.digest ?? 'auto';
  if (mode === 'force' || (mode === 'auto' && (weekday === 1 || weekday === 2))) await sendDigests(today, run);
  return run;
}
