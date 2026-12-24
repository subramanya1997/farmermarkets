/**
 * Emails about seasons and the wait-list, sent through `sendOrganizerEmail`
 * like every other account email (`ORGANIZER_EMAIL_LOG_ONLY=1` prints them).
 * Anything an organizer typed is escaped before it reaches HTML.
 */
import 'server-only';
import { BUTTON, EMAIL_P, emailLayout } from './newsletter';
import { escapeHtml } from './organizerEmails';
import { absoluteUrl } from './site';

interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

const VENDOR_FOOTER = 'You are getting this because this address has a vendor account on Farmer Markets.';

function build(input: { subject: string; paragraphs: string[]; note?: string | null; cta: { href: string; label: string } }): EmailContent {
  const note = input.note?.trim();
  return {
    subject: input.subject,
    text: `${input.paragraphs.join('\n\n')}${note ? `\n\nNote from the market: ${note}` : ''}\n\n${input.cta.label}: ${input.cta.href}`,
    html: emailLayout({
      heading: escapeHtml(input.subject),
      body: `${input.paragraphs.map((paragraph) => `<p ${EMAIL_P}>${escapeHtml(paragraph)}</p>`).join('\n')}
${note ? `<p ${EMAIL_P}><strong>Note from the market:</strong> ${escapeHtml(note)}</p>` : ''}
<p ${EMAIL_P}><a href="${escapeHtml(input.cta.href)}" ${BUTTON}>${input.cta.label}</a></p>`,
      footer: VENDOR_FOOTER,
    }),
  };
}

/** The vendor was put on the wait-list instead of approved or denied. */
export function waitlistedEmail(input: { marketName: string; seasonName: string; place: number; note?: string | null }): EmailContent {
  return build({
    subject: `You are on the wait-list at ${input.marketName}`,
    paragraphs: [
      `${input.marketName} does not have a spot for you right now, so it put your application for the ${input.seasonName} on its wait-list. You are number ${input.place} in line.`,
      'There is nothing you need to do. If a spot opens, the market can approve you with one tap and we will email you right away.',
    ],
    note: input.note,
    cta: { href: absoluteUrl('/vendor/markets'), label: 'See where you stand' },
  });
}

/** Approved, with wording for a spot opening from the wait-list and for a season that has not started. */
export function seasonApprovedEmail(input: {
  marketName: string;
  marketSlug: string;
  seasonName: string;
  /** Approved from the wait-list. */
  promoted: boolean;
  /** The season has not started, so the vendor is not on the market page yet. */
  upcoming: boolean;
  privateProfile?: boolean;
  note?: string | null;
}): EmailContent {
  if (input.privateProfile) return build({
    subject: `Approved for ${input.seasonName} at ${input.marketName}`,
    paragraphs: ['The organizer approved your business. Check which dates and products are confirmed before you attend. Your vendor profile remains private.'],
    note: input.note,
    cta: { href: absoluteUrl('/vendor/markets'), label: 'View decisions' },
  });
  const opening = input.promoted ? `A spot opened at ${input.marketName} and the market gave it to you.` : 'Your application was approved.';
  return build({
    subject: input.promoted
      ? `A spot opened for you at ${input.marketName}`
      : input.upcoming
        ? `You are in for the ${input.seasonName} at ${input.marketName}`
        : `You are listed at ${input.marketName}`,
    paragraphs: [
      input.upcoming
        ? `${opening} You are in for the ${input.seasonName}, and you will appear on the ${input.marketName} page on Farmer Markets when that season starts.`
        : `${opening} You now appear on the ${input.marketName} page on Farmer Markets.`,
    ],
    note: input.note,
    cta: input.upcoming
      ? { href: absoluteUrl('/vendor/markets'), label: 'Open your markets' }
      : { href: absoluteUrl(`/markets/${input.marketSlug}`), label: 'See the market page' },
  });
}

/** Tells last season's vendors that the next season is open, with a one-tap way back in. */
export function seasonOpenEmail(input: { marketName: string; marketSlug: string; seasonName: string; seasonId: string; closesOn?: string | null }): EmailContent {
  const closes = input.closesOn
    ? ` Applications close on ${new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${input.closesOn}T00:00:00Z`))}.`
    : '';
  return build({
    subject: `${input.marketName} is taking applications for the ${input.seasonName}`,
    paragraphs: [
      `${input.marketName} has opened applications for the ${input.seasonName}.${closes}`,
      'Review this season’s dates and requirements before applying again.',
    ],
    cta: { href: absoluteUrl(`/vendor/markets/apply?market=${encodeURIComponent(input.marketSlug)}&season=${input.seasonId}`), label: 'Apply again' },
  });
}
