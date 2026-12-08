/**
 * The rules of organizer messages as small pure functions: who a message can
 * go to, what a ready-made starter says, how a delivery's status moves, and
 * the daily limits. Kept free of database, framework and Node imports so node
 * tests cover them directly and the compose screen can use them too.
 */

/* ------------------------------------------------------------------ *
 * Limits
 * ------------------------------------------------------------------ */

export const MAX_MESSAGE_SUBJECT = 120;
export const MAX_MESSAGE_BODY = 3000;
/** Messages one market may send in any 24 hours. */
export const DAILY_MESSAGE_CAP = 5;
/** Vendors one market may address in any 24 hours, across all its messages. */
export const DAILY_RECIPIENT_CAP = 1000;
/** The same subject and message cannot go out twice within this window. */
export const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;
export type MessageWeekday = (typeof WEEKDAYS)[number];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/* ------------------------------------------------------------------ *
 * Audiences
 * ------------------------------------------------------------------ */

/** A vendor with an open application at the market: the only people a message can reach. */
export interface MessageCandidate {
  vendorId: string;
  name: string;
  status: 'approved' | 'pending' | 'waitlisted';
  /** Product codes from the vendor's profile. */
  products: readonly string[];
  /** Weekday codes the vendor attends. */
  days: readonly string[];
  /** A required document is missing or was turned down. */
  needsPaperwork: boolean;
}

export type MessageAudience =
  | { type: 'approved' }
  | { type: 'pending' }
  | { type: 'waitlisted' }
  | { type: 'paperwork' }
  | { type: 'product'; product: string }
  | { type: 'day'; day: MessageWeekday }
  | { type: 'picked'; vendorIds: string[] };

export type MessageAudienceType = MessageAudience['type'];

/** Reads an audience sent by a form. Anything unexpected is null, never a wider audience. */
export function parseAudience(input: unknown): MessageAudience | null {
  if (!input || typeof input !== 'object') return null;
  const value = input as Record<string, unknown>;
  switch (value.type) {
    case 'approved':
    case 'pending':
    case 'waitlisted':
    case 'paperwork':
      return { type: value.type };
    case 'product':
      return typeof value.product === 'string' && /^[a-z_]{2,40}$/.test(value.product) ? { type: 'product', product: value.product } : null;
    case 'day':
      return (WEEKDAYS as readonly unknown[]).includes(value.day) ? { type: 'day', day: value.day as MessageWeekday } : null;
    case 'picked': {
      if (!Array.isArray(value.vendorIds)) return null;
      const ids = [...new Set(value.vendorIds.filter((id): id is string => typeof id === 'string' && UUID.test(id)))];
      return ids.length > 0 && ids.length <= 500 ? { type: 'picked', vendorIds: ids } : null;
    }
    default:
      return null;
  }
}

/**
 * Who an audience reaches, out of the market's own candidates. Groups by
 * product, day and paperwork are drawn from approved vendors; hand-picked
 * ids that are not candidates of this market are dropped.
 */
export function audienceMembers<T extends MessageCandidate>(audience: MessageAudience, candidates: readonly T[]): T[] {
  const approved = candidates.filter((candidate) => candidate.status === 'approved');
  switch (audience.type) {
    case 'approved':
      return approved;
    case 'pending':
      return candidates.filter((candidate) => candidate.status === 'pending');
    case 'waitlisted':
      return candidates.filter((candidate) => candidate.status === 'waitlisted');
    case 'paperwork':
      return candidates.filter((candidate) => candidate.needsPaperwork);
    case 'product':
      return approved.filter((candidate) => candidate.products.includes(audience.product));
    case 'day':
      return approved.filter((candidate) => candidate.days.includes(audience.day));
    case 'picked': {
      const wanted = new Set(audience.vendorIds);
      return candidates.filter((candidate) => wanted.has(candidate.vendorId));
    }
  }
}

/** "fresh_produce" reads "Fresh produce". */
export function productName(code: string): string {
  const words = code.replaceAll('_', ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : '';
}

export function dayName(day: string): string {
  return day ? `${day[0].toUpperCase()}${day.slice(1)}s` : '';
}

/** The audience in words, for the history list and the confirmation line. */
export function audienceLabel(audience: MessageAudience, count?: number): string {
  switch (audience.type) {
    case 'approved':
      return 'Approved vendors';
    case 'pending':
      return 'Applicants waiting';
    case 'waitlisted':
      return 'Vendors on the wait-list';
    case 'paperwork':
      return 'Vendors with paperwork to finish';
    case 'product':
      return `Vendors selling ${productName(audience.product).toLowerCase()}`;
    case 'day':
      return `${dayName(audience.day).replace(/s$/, '')} vendors`;
    case 'picked': {
      const n = count ?? audience.vendorIds.length;
      return n === 1 ? '1 vendor you picked' : `${n} vendors you picked`;
    }
  }
}

/** Products and days that at least one approved vendor has, in a stable order, with how many. */
export function audienceFacets(candidates: readonly MessageCandidate[]): { products: { code: string; count: number }[]; days: { day: MessageWeekday; count: number }[] } {
  const approved = candidates.filter((candidate) => candidate.status === 'approved');
  const products = new Map<string, number>();
  for (const candidate of approved) for (const code of new Set(candidate.products)) products.set(code, (products.get(code) ?? 0) + 1);
  return {
    products: [...products].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code)),
    days: WEEKDAYS.map((day) => ({ day, count: approved.filter((candidate) => candidate.days.includes(day)).length })).filter((row) => row.count > 0),
  };
}

/* ------------------------------------------------------------------ *
 * The message itself
 * ------------------------------------------------------------------ */

export type MessageIssue = { path: 'subject' | 'body' | 'audience'; message: string };

/**
 * Tidies what was typed. The message is plain text from start to finish:
 * nothing in it is ever treated as HTML, and control characters are dropped.
 */
export function cleanMessage(input: { subject: unknown; body: unknown }): { ok: true; subject: string; body: string } | { ok: false; errors: MessageIssue[] } {
  const control = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
  const subject = String(input.subject ?? '').replace(control, '').replace(/\s+/g, ' ').trim();
  const body = String(input.body ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(control, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const errors: MessageIssue[] = [];
  if (subject.length < 3) errors.push({ path: 'subject', message: 'Write a short subject' });
  else if (subject.length > MAX_MESSAGE_SUBJECT) errors.push({ path: 'subject', message: `Keep the subject under ${MAX_MESSAGE_SUBJECT} characters` });
  if (body.length < 10) errors.push({ path: 'body', message: 'Write a message of at least a sentence' });
  else if (body.length > MAX_MESSAGE_BODY) errors.push({ path: 'body', message: `Keep the message under ${MAX_MESSAGE_BODY.toLocaleString('en-US')} characters` });
  return errors.length ? { ok: false, errors } : { ok: true, subject, body };
}

export function messageParagraphs(body: string): string[] {
  return body
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

/** The first line or so of a message, for lists. */
export function messageSnippet(body: string, max = 110): string {
  const flat = body.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

/**
 * The name vendors see in their inbox: the market, sent through the site.
 * Anything that could break out of an email header is removed.
 */
export function senderName(marketName: string): string {
  const clean = marketName.replace(/[\r\n"<>\\,;:@]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 70);
  return clean ? `${clean} via Farmer Markets` : 'Farmer Markets';
}

/** Puts a display name on the site's sending address: `Name <address>`. */
export function fromHeader(configuredFrom: string, displayName: string): string {
  const address = /<([^<>]+)>/.exec(configuredFrom)?.[1] ?? configuredFrom.trim();
  return `${displayName} <${address}>`;
}

/* ------------------------------------------------------------------ *
 * Starters: a message that is ready to send
 * ------------------------------------------------------------------ */

export interface MessageStarter {
  id: 'weather-closed' | 'weekly-reminder' | 'welcome' | 'paperwork';
  label: string;
  /** One line on the picker. */
  hint: string;
  audience: MessageAudience;
  subject: (marketName: string) => string;
  body: (marketName: string) => string;
}

export const MESSAGE_STARTERS: readonly MessageStarter[] = [
  {
    id: 'weather-closed',
    label: 'Closed for weather',
    hint: 'Tell every vendor the market is off today.',
    audience: { type: 'approved' },
    subject: (market) => `${market} is closed today because of the weather`,
    body: (market) =>
      `${market} is closed today because of the weather. Please do not set up.\n\nWe plan to be back on our next market day. Reply to this email if you have any questions.`,
  },
  {
    id: 'weekly-reminder',
    label: 'Reminder for this week',
    hint: 'A nudge before market day.',
    audience: { type: 'approved' },
    subject: (market) => `See you at ${market} this week`,
    body: (market) =>
      `A reminder that ${market} is on this week at the usual time and place.\n\nPlease arrive in time to be set up before opening. If you cannot make it, reply to this email so we can plan around your space.`,
  },
  {
    id: 'welcome',
    label: 'Welcome to the market',
    hint: 'A hello for your approved vendors.',
    audience: { type: 'approved' },
    subject: (market) => `Welcome to ${market}`,
    body: (market) =>
      `Welcome to ${market}. We are glad to have you with us.\n\nYou are now on our vendor list and on our market page. Reply to this email with any questions about setup, parking or what to bring on your first day.`,
  },
  {
    id: 'paperwork',
    label: 'Paperwork reminder',
    hint: 'Only goes to vendors with a document missing.',
    audience: { type: 'paperwork' },
    subject: (market) => `Please finish your paperwork for ${market}`,
    body: (market) =>
      `We are still missing a document from you for ${market}.\n\nSign in to Farmer Markets, open Markets and add what is missing. It only takes a minute on a phone. Reply to this email if you need help.`,
  },
];

export function findStarter(id: unknown): MessageStarter | null {
  return MESSAGE_STARTERS.find((starter) => starter.id === id) ?? null;
}

/* ------------------------------------------------------------------ *
 * Daily limits
 * ------------------------------------------------------------------ */

/**
 * Why a market may not send right now, or null. `earlier` are the market's
 * other messages from the last 24 hours.
 */
export function sendingLimit(
  earlier: readonly { subject: string; body: string; recipientCount: number; createdAt: Date }[],
  next: { subject: string; body: string; recipientCount: number; createdAt: Date },
): string | null {
  const day = earlier.filter((row) => next.createdAt.getTime() - row.createdAt.getTime() < DAY_MS);
  if (day.some((row) => row.subject === next.subject && row.body === next.body && next.createdAt.getTime() - row.createdAt.getTime() < DUPLICATE_WINDOW_MS)) {
    return 'This exact message was sent a few minutes ago. It was not sent again.';
  }
  if (day.length >= DAILY_MESSAGE_CAP) {
    return `A market can send ${DAILY_MESSAGE_CAP} messages a day, and this market has reached that. Try again tomorrow.`;
  }
  const addressed = day.reduce((sum, row) => sum + row.recipientCount, 0);
  if (addressed + next.recipientCount > DAILY_RECIPIENT_CAP) {
    return `A market can message ${DAILY_RECIPIENT_CAP.toLocaleString('en-US')} vendors a day in all, and this would go past that. Try a smaller group or wait until tomorrow.`;
  }
  return null;
}

/* ------------------------------------------------------------------ *
 * Delivery status
 * ------------------------------------------------------------------ */

export const DELIVERY_STATUSES = ['queued', 'sent', 'delivered', 'opened', 'bounced', 'failed', 'not_emailed'] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export function readDeliveryStatus(value: unknown): DeliveryStatus {
  return (DELIVERY_STATUSES as readonly unknown[]).includes(value) ? (value as DeliveryStatus) : 'queued';
}

/** What a provider event means for one delivery. */
export type DeliveryEvent = 'sent' | 'delivered' | 'opened' | 'bounced' | 'failed' | 'complained';

/** Maps a Resend webhook event type to ours; events we do not track are null. */
export function deliveryEventFrom(type: unknown): DeliveryEvent | null {
  switch (type) {
    case 'email.sent':
      return 'sent';
    case 'email.delivered':
      return 'delivered';
    case 'email.opened':
    case 'email.clicked':
      return 'opened';
    case 'email.bounced':
    case 'email.suppressed':
      return 'bounced';
    case 'email.failed':
      return 'failed';
    case 'email.complained':
      return 'complained';
    default:
      return null;
  }
}

const PROGRESS: Record<DeliveryStatus, number> = { not_emailed: -1, queued: 0, sent: 1, delivered: 2, opened: 3, bounced: 4, failed: 4 };

/**
 * The status after an event. Webhooks arrive in any order and more than
 * once, so status only ever moves forward: an open is never undone by a
 * late "delivered", and a bounce is not undone by anything except proof the
 * email was opened. A complaint does not change the status.
 */
export function nextDeliveryStatus(current: DeliveryStatus, event: DeliveryEvent): DeliveryStatus {
  if (event === 'complained' || current === 'not_emailed') return current;
  if (event === 'opened') return 'opened';
  if (current === 'opened') return current;
  return PROGRESS[event] > PROGRESS[current] ? event : current;
}

export interface DeliveryCounts {
  total: number;
  /** Handed to the email service. */
  sent: number;
  /** Reached the inbox (opened ones included). */
  delivered: number;
  opened: number;
  /** Bounced or failed. */
  bounced: number;
  /** No email went out: the vendor turned this market's email off. They still see it in their dashboard. */
  notEmailed: number;
  /** Still on its way out. */
  queued: number;
}

export function deliveryCounts(statuses: readonly string[]): DeliveryCounts {
  const counts: DeliveryCounts = { total: statuses.length, sent: 0, delivered: 0, opened: 0, bounced: 0, notEmailed: 0, queued: 0 };
  for (const raw of statuses) {
    const status = readDeliveryStatus(raw);
    if (status === 'not_emailed') counts.notEmailed += 1;
    else if (status === 'queued') counts.queued += 1;
    else if (status === 'bounced' || status === 'failed') {
      counts.sent += status === 'bounced' ? 1 : 0;
      counts.bounced += 1;
    } else {
      counts.sent += 1;
      if (status === 'delivered' || status === 'opened') counts.delivered += 1;
      if (status === 'opened') counts.opened += 1;
    }
  }
  return counts;
}

export const DELIVERY_LABELS: Record<DeliveryStatus, string> = {
  queued: 'Sending',
  sent: 'Sent',
  delivered: 'Delivered',
  opened: 'Opened',
  bounced: 'Bounced',
  failed: 'Failed',
  not_emailed: 'Email off',
};
