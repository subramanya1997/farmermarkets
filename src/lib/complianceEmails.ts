/**
 * Emails about vendor paperwork: the expiry reminders to vendors, a market
 * asking for a new copy, and the weekly digest to organizers. Sent through
 * `sendOrganizerEmail`, so `ORGANIZER_EMAIL_LOG_ONLY=1` prints these too.
 *
 * Document names and market names are typed by people: all of it is escaped
 * before it reaches HTML.
 */
import 'server-only';
import { BUTTON, EMAIL_P, emailLayout } from './newsletter';
import { escapeHtml } from './organizerEmails';
import { absoluteUrl } from './site';
import { expiryPhrase, type ExpiryReminderKind } from './complianceRules';

interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

const VENDOR_FOOTER = 'You are getting this because this address has a vendor account on Farmer Markets and keeps documents there.';
const LIST = 'style="margin:0 0 16px;padding-left:20px;font-size:15px;line-height:1.6;color:#3f3f46"';

const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

export function longDay(isoDay: string): string {
  const date = new Date(`${isoDay}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? isoDay : dayFormat.format(date);
}

function listOf(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export interface ExpiringDocument {
  label: string;
  expiresOn: string;
  kind: ExpiryReminderKind;
  /** Markets that hold this document. */
  marketNames: string[];
}

/** One email per vendor per run, naming every document that just hit a reminder day. */
export function expiryReminderEmail(input: { documents: ExpiringDocument[]; today: string }): EmailContent {
  const url = absoluteUrl('/vendor/documents');
  const expired = input.documents.filter((document) => document.kind === 'expiry-0');
  const first = input.documents[0];
  const one = input.documents.length === 1;
  const when = (document: ExpiringDocument) =>
    document.expiresOn < input.today ? `expired ${expiryPhrase(document.expiresOn, input.today)}` : document.expiresOn === input.today ? 'expires today' : `expires ${expiryPhrase(document.expiresOn, input.today)}`;
  const subject = one
    ? `Your ${first.label} ${when(first)}`
    : expired.length
      ? `${expired.length === input.documents.length ? `${expired.length} of your documents have` : 'Some of your documents have'} expired`
      : `${input.documents.length} of your documents expire soon`;
  const lines = input.documents.map((document) => {
    const where = document.marketNames.length ? `. On file with ${listOf(document.marketNames)}` : '';
    return `${document.label}: ${when(document)} (${longDay(document.expiresOn)})${where}`;
  });
  const lead = one
    ? `Your ${first.label} ${when(first)}, on ${longDay(first.expiresOn)}.${first.marketNames.length ? ` It is on file with ${listOf(first.marketNames)}.` : ''}`
    : 'These documents in your Farmer Markets locker are running out:';
  const ask = 'Upload the new copy once and every market that has the old one gets it. Tap Replace next to the document.';
  return {
    subject,
    text: `${lead}${one ? '' : `\n\n${lines.map((line) => `- ${line}`).join('\n')}`}\n\n${ask}\n\nOpen your documents: ${url}`,
    html: emailLayout({
      heading: escapeHtml(subject),
      body: `<p ${EMAIL_P}>${escapeHtml(lead)}</p>
${one ? '' : `<ul ${LIST}>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`}
<p ${EMAIL_P}>${escapeHtml(ask)}</p>
<p ${EMAIL_P}><a href="${escapeHtml(url)}" ${BUTTON}>Open your documents</a></p>`,
      footer: VENDOR_FOOTER,
    }),
  };
}

/** A market asks a vendor for documents: `items` say what and why. */
export function paperworkRequestEmail(input: { marketName: string; items: { label: string; reason: string }[] }): EmailContent {
  const url = absoluteUrl('/vendor/documents');
  const one = input.items.length === 1;
  const subject = one ? `${input.marketName} needs your ${input.items[0].label}` : `${input.marketName} needs ${input.items.length} documents from you`;
  const lead = one
    ? `${input.marketName} asked for your ${input.items[0].label}: ${input.items[0].reason}.`
    : `${input.marketName} asked you for these documents:`;
  const lines = input.items.map((item) => `${item.label}: ${item.reason}`);
  const ask = 'It takes a minute on a phone: open your documents and send what the market needs.';
  return {
    subject,
    text: `${lead}${one ? '' : `\n\n${lines.map((line) => `- ${line}`).join('\n')}`}\n\n${ask}\n\nOpen your documents: ${url}`,
    html: emailLayout({
      heading: escapeHtml(subject),
      body: `<p ${EMAIL_P}>${escapeHtml(lead)}</p>
${one ? '' : `<ul ${LIST}>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`}
<p ${EMAIL_P}>${escapeHtml(ask)}</p>
<p ${EMAIL_P}><a href="${escapeHtml(url)}" ${BUTTON}>Open your documents</a></p>`,
      footer: VENDOR_FOOTER,
    }),
  };
}

export interface DigestMarket {
  marketName: string;
  /** Where the board for this market opens. */
  boardUrl: string;
  /** "Green Gold Farm: Liability insurance expired 3 days ago". */
  expired: string[];
  expiring: string[];
  /** Vendors with something missing or waiting on the organizer, as counts. */
  missing: number;
  waiting: number;
}

function digestLines(market: DigestMarket): string[] {
  const more: string[] = [];
  if (market.missing) more.push(`${market.missing} ${market.missing === 1 ? 'vendor is' : 'vendors are'} missing a document`);
  if (market.waiting) more.push(`${market.waiting} ${market.waiting === 1 ? 'vendor is' : 'vendors are'} waiting for you to review one`);
  return more;
}

/** The weekly paperwork digest: one market for its organizers, several for the admins. */
export function paperworkDigestEmail(input: { markets: DigestMarket[]; audience: 'organizer' | 'admin' }): EmailContent {
  const single = input.markets.length === 1 ? input.markets[0] : null;
  const expired = input.markets.reduce((sum, market) => sum + market.expired.length, 0);
  const expiring = input.markets.reduce((sum, market) => sum + market.expiring.length, 0);
  const counts = [expired ? `${expired} expired` : null, expiring ? `${expiring} expiring soon` : null].filter(Boolean).join(', ');
  const subject = `Vendor paperwork this week${single ? ` at ${single.marketName}` : ''}: ${counts}`;
  const textBlocks: string[] = [];
  const htmlBlocks: string[] = [];
  for (const market of input.markets) {
    const text: string[] = [];
    const html: string[] = [];
    if (!single) {
      text.push(market.marketName);
      html.push(`<p ${EMAIL_P}><strong>${escapeHtml(market.marketName)}</strong></p>`);
    }
    for (const [title, lines] of [['Expired', market.expired], ['Expiring in the next 30 days', market.expiring]] as const) {
      if (!lines.length) continue;
      text.push(`${title}:\n${lines.map((line) => `- ${line}`).join('\n')}`);
      html.push(`<p ${EMAIL_P}><strong>${title}</strong></p><ul ${LIST}>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul>`);
    }
    const more = digestLines(market);
    if (more.length) {
      text.push(`Also: ${more.join(', ')}.`);
      html.push(`<p ${EMAIL_P}>Also: ${escapeHtml(more.join(', '))}.</p>`);
    }
    text.push(`Open the paperwork board: ${market.boardUrl}`);
    html.push(`<p ${EMAIL_P}><a href="${escapeHtml(market.boardUrl)}" ${BUTTON}>Open the paperwork board</a></p>`);
    textBlocks.push(text.join('\n\n'));
    htmlBlocks.push(html.join('\n'));
  }
  const lead = 'Vendors were already emailed about their own documents. From the board you can ask any of them for a new copy with one tap.';
  return {
    subject,
    text: `${textBlocks.join('\n\n')}\n\n${lead}`,
    html: emailLayout({
      heading: single ? `Vendor paperwork at ${escapeHtml(single.marketName)}` : 'Vendor paperwork this week',
      body: `${htmlBlocks.join('\n')}\n<p ${EMAIL_P}>${escapeHtml(lead)}</p>`,
      footer:
        input.audience === 'organizer'
          ? 'You are getting this once a week because you manage a market on Farmer Markets and a vendor document needs attention. Weeks with nothing to report send nothing.'
          : 'Sent to Farmer Markets admins for markets without an organizer.',
    }),
  };
}
