/**
 * How an organizer's message leaves the site. Email is the only channel
 * today. The rest of the feature talks to this small interface, so adding
 * SMS later means one more `MessageChannel` here and a phone number on the
 * recipient; nothing else changes shape.
 *
 * With `ORGANIZER_EMAIL_LOG_ONLY=1`, or with no Resend key, the email
 * channel prints each message to the server log and sends nothing.
 */
import 'server-only';
import { randomUUID } from 'node:crypto';
import { newsletterMailConfig } from './newsletter';
import { fromHeader } from './messageRules';

export type ChannelId = 'email';

export interface OutgoingItem {
  /** Our id for this delivery (the recipient row). */
  recipientId: string;
  /** Email address for the email channel. */
  to: string;
  subject: string;
  text: string;
  html: string;
  /** One-click target for mail clients (RFC 8058). */
  unsubscribeUrl: string;
}

export interface OutgoingBatch {
  /** Shown as the sender's name. */
  fromName: string;
  replyTo: string;
  /** Makes a retried call a no-op at the provider. */
  idempotencyKey: string;
  items: OutgoingItem[];
}

export interface ChannelResult {
  recipientId: string;
  ok: boolean;
  /** The provider's id for the delivery; its webhooks name it. */
  providerId?: string;
  error?: string;
}

export interface MessageChannel {
  id: ChannelId;
  /** Up to this many items per `send` call. */
  batchSize: number;
  /** Null when the channel can send; otherwise why not, in words for the organizer. */
  unavailable(): string | null;
  /** True when nothing really leaves the machine. */
  dryRun(): boolean;
  send(batch: OutgoingBatch): Promise<ChannelResult[]>;
}

function emailLogOnly(): boolean {
  return !newsletterMailConfig() || process.env.ORGANIZER_EMAIL_LOG_ONLY === '1';
}

const emailChannel: MessageChannel = {
  id: 'email',
  batchSize: 100,
  unavailable() {
    return emailLogOnly() && process.env.NODE_ENV === 'production' ? 'Email is not set up on the site yet, so nothing was sent.' : null;
  },
  dryRun: emailLogOnly,
  async send(batch) {
    if (emailLogOnly()) {
      return batch.items.map((item) => {
        const providerId = `log-${randomUUID()}`;
        console.info(
          `[market message] id=${providerId} from="${batch.fromName}" reply-to=${batch.replyTo} to=${item.to} subject="${item.subject}"\n${item.text}`,
        );
        return { recipientId: item.recipientId, ok: true, providerId };
      });
    }
    const config = newsletterMailConfig()!;
    const { data, error } = await config.resend.batch.send(
      batch.items.map((item) => ({
        from: fromHeader(config.from, batch.fromName),
        to: item.to,
        replyTo: batch.replyTo,
        subject: item.subject,
        text: item.text,
        html: item.html,
        headers: {
          'List-Unsubscribe': `<${item.unsubscribeUrl}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
        },
        tags: [{ name: 'kind', value: 'market_message' }],
      })),
      { idempotencyKey: batch.idempotencyKey },
    );
    if (error || !data) {
      console.error('Market message batch failed:', error?.name);
      return batch.items.map((item) => ({ recipientId: item.recipientId, ok: false, error: 'The email service refused it' }));
    }
    return batch.items.map((item, index) => {
      const providerId = data.data[index]?.id;
      return providerId ? { recipientId: item.recipientId, ok: true, providerId } : { recipientId: item.recipientId, ok: false, error: 'The email service refused it' };
    });
  },
};

const CHANNELS: Record<ChannelId, MessageChannel> = { email: emailChannel };

export function messageChannel(id: ChannelId = 'email'): MessageChannel {
  return CHANNELS[id];
}
