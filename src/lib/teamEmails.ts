/**
 * The two emails this area sends: a teammate invitation and a roster
 * invitation to a vendor. Both go to an address the organizer typed, so they
 * repeat no free text from the organizer: only the market's name (from the
 * directory), the inviter's own verified email, and a link.
 */
import 'server-only';
import { BUTTON, EMAIL_P, emailLayout } from './newsletter';
import { escapeHtml } from './organizerEmails';
import { ROLE_LABELS, ROLE_SUMMARIES, type MarketRole } from './marketRoles';

interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

export function teamInviteEmail(input: { marketName: string; inviterEmail: string; role: MarketRole; joinUrl: string }): EmailContent {
  const role = ROLE_LABELS[input.role].toLowerCase();
  const lead = `${input.inviterEmail} invited you to help run ${input.marketName} on Farmer Markets, as ${role === 'owner' ? 'an' : 'a'} ${role}.`;
  return {
    subject: `Join the ${input.marketName} team on Farmer Markets`,
    text: `${lead}\n\n${ROLE_SUMMARIES[input.role]}\n\nOpen this link and enter this email address. We will send you a code to sign in, no password needed:\n${input.joinUrl}\n\nIf you were not expecting this, you can ignore it.`,
    html: emailLayout({
      heading: `Join the ${escapeHtml(input.marketName)} team`,
      body: `<p ${EMAIL_P}>${escapeHtml(lead)}</p>
<p ${EMAIL_P}>${escapeHtml(ROLE_SUMMARIES[input.role])}</p>
<p ${EMAIL_P}><a href="${escapeHtml(input.joinUrl)}" ${BUTTON}>Join the team</a></p>
<p ${EMAIL_P}>Enter this email address and we will send you a code to sign in. No password needed. If you were not expecting this, you can ignore it.</p>`,
      footer: 'You are getting this because someone who runs this market on Farmer Markets invited this address.',
    }),
  };
}

export function rosterInviteEmail(input: { marketName: string; inviterEmail: string; inviteUrl: string }): EmailContent {
  const lead = `${input.marketName} is keeping its vendor list on Farmer Markets, the directory shoppers use to find farmers markets, and has you on it.`;
  return {
    subject: `${input.marketName} invited you to its vendor list`,
    text: `${lead}\n\nConfirm your spot with this link. Your details are already filled in, so it takes about a minute:\n${input.inviteUrl}\n\nYou get a free page for your business, and shoppers see you on the market's page. Questions? Reply to the market at ${input.inviterEmail}.\n\nIf you do not sell at this market, you can ignore this email. Nothing is set up unless you accept.`,
    html: emailLayout({
      heading: `${escapeHtml(input.marketName)} invited you`,
      body: `<p ${EMAIL_P}>${escapeHtml(lead)}</p>
<p ${EMAIL_P}><a href="${escapeHtml(input.inviteUrl)}" ${BUTTON}>Confirm your spot</a></p>
<p ${EMAIL_P}>Your details are already filled in, so it takes about a minute. You get a free page for your business, and shoppers see you on the market's page.</p>
<p ${EMAIL_P}>Questions? Write to the market at ${escapeHtml(input.inviterEmail)}. If you do not sell at this market, you can ignore this email. Nothing is set up unless you accept.</p>`,
      footer: 'You are getting this because a market you sell at added this address to its vendor list on Farmer Markets.',
    }),
  };
}
