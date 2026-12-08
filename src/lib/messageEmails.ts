/**
 * The email a vendor gets when a market's organizer messages them. The
 * organizer's words are plain text: every character is escaped, so nothing
 * they type can become markup, a link or an image.
 */
import 'server-only';
import { EMAIL_P, LINK, emailLayout } from './newsletter';
import { escapeHtml } from './organizerEmails';
import { messageParagraphs } from './messageRules';
import { absoluteUrl } from './site';

/** The page behind "Stop emails from this market": it asks first, so a mail scanner following links changes nothing. */
export function marketEmailsPage(token: string): string {
  return absoluteUrl(`/market-emails?token=${token}`);
}

/** One-click target for mail clients (RFC 8058): a POST here opts out. */
export function marketUnsubscribeLink(token: string): string {
  return absoluteUrl(`/api/vendor/market-unsubscribe?token=${token}`);
}

export function marketMessageEmail(input: { marketName: string; subject: string; body: string; unsubscribeToken: string }): { subject: string; text: string; html: string } {
  const paragraphs = messageParagraphs(input.body);
  const inbox = absoluteUrl('/vendor/messages');
  const stop = marketEmailsPage(input.unsubscribeToken);
  const why = `${input.marketName} sent this through Farmer Markets because you applied to sell there. Reply to this email to reach the organizer.`;
  return {
    subject: input.subject,
    text: `${paragraphs.join('\n\n')}\n\n${why}\nAll your messages: ${inbox}\nStop emails from this market: ${stop}`,
    html: emailLayout({
      heading: escapeHtml(input.subject),
      body: `<p style="margin:0 0 16px;font-size:13px;color:#71717a">From ${escapeHtml(input.marketName)}</p>
${paragraphs.map((paragraph) => `<p ${EMAIL_P}>${escapeHtml(paragraph).replaceAll('\n', '<br>')}</p>`).join('\n')}
<p ${EMAIL_P}><a href="${escapeHtml(inbox)}" ${LINK}>See all your messages</a></p>`,
      footer: `${escapeHtml(why)} <a href="${escapeHtml(stop)}" style="color:#a1a1aa">Stop emails from this market</a>`,
    }),
  };
}
