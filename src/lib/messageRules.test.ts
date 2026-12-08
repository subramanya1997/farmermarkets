import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAILY_MESSAGE_CAP,
  DAILY_RECIPIENT_CAP,
  MESSAGE_STARTERS,
  audienceFacets,
  audienceLabel,
  audienceMembers,
  cleanMessage,
  deliveryCounts,
  deliveryEventFrom,
  fromHeader,
  nextDeliveryStatus,
  parseAudience,
  senderName,
  sendingLimit,
  type MessageCandidate,
} from './messageRules.ts';
import { signWebhook, verifyWebhook } from './messageWebhook.ts';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';
const OUTSIDER = '99999999-9999-4999-8999-999999999999';

const candidates: MessageCandidate[] = [
  { vendorId: A, name: 'Green Hollow Farm', status: 'approved', products: ['fresh_produce', 'eggs'], days: ['saturday'], needsPaperwork: false },
  { vendorId: B, name: 'Maple Ridge Bakery', status: 'approved', products: ['baked_goods'], days: ['saturday', 'wednesday'], needsPaperwork: true },
  { vendorId: C, name: 'New Applicant', status: 'pending', products: ['eggs'], days: ['saturday'], needsPaperwork: false },
];
const ids = (rows: MessageCandidate[]) => rows.map((row) => row.vendorId);

test('audiences only ever reach the market own candidates', () => {
  assert.deepEqual(ids(audienceMembers({ type: 'approved' }, candidates)), [A, B]);
  assert.deepEqual(ids(audienceMembers({ type: 'pending' }, candidates)), [C]);
  assert.deepEqual(ids(audienceMembers({ type: 'waitlisted' }, [...candidates, { ...candidates[0], vendorId: 'w', status: 'waitlisted' }])), ['w']);
  assert.deepEqual(ids(audienceMembers({ type: 'paperwork' }, candidates)), [B]);
  // By product and by day are drawn from approved vendors, so the waiting applicant with eggs is left out.
  assert.deepEqual(ids(audienceMembers({ type: 'product', product: 'eggs' }, candidates)), [A]);
  assert.deepEqual(ids(audienceMembers({ type: 'day', day: 'wednesday' }, candidates)), [B]);
  // A hand-picked id from another market is dropped, never added.
  assert.deepEqual(ids(audienceMembers({ type: 'picked', vendorIds: [C, OUTSIDER] }, candidates)), [C]);
  assert.deepEqual(audienceMembers({ type: 'picked', vendorIds: [OUTSIDER] }, candidates), []);
});

test('parseAudience refuses anything it does not know', () => {
  assert.deepEqual(parseAudience({ type: 'approved', extra: 1 }), { type: 'approved' });
  assert.deepEqual(parseAudience({ type: 'day', day: 'saturday' }), { type: 'day', day: 'saturday' });
  assert.deepEqual(parseAudience({ type: 'picked', vendorIds: [A, A, 'nope', 4] }), { type: 'picked', vendorIds: [A] });
  for (const bad of [null, 'approved', {}, { type: 'everyone' }, { type: 'day', day: 'someday' }, { type: 'product' }, { type: 'picked', vendorIds: [] }, { type: 'picked', vendorIds: 'x' }]) {
    assert.equal(parseAudience(bad), null);
  }
});

test('facets and labels', () => {
  const facets = audienceFacets(candidates);
  assert.deepEqual(facets.days, [
    { day: 'wednesday', count: 1 },
    { day: 'saturday', count: 2 },
  ]);
  assert.deepEqual(facets.products.map((row) => row.code).sort(), ['baked_goods', 'eggs', 'fresh_produce']);
  assert.equal(audienceLabel({ type: 'product', product: 'baked_goods' }), 'Vendors selling baked goods');
  assert.equal(audienceLabel({ type: 'day', day: 'saturday' }), 'Saturday vendors');
  assert.equal(audienceLabel({ type: 'picked', vendorIds: [A, OUTSIDER] }, 1), '1 vendor you picked');
});

test('cleanMessage keeps plain text and enforces lengths', () => {
  const ok = cleanMessage({ subject: '  Market   closed\ttoday ', body: 'Line one\r\nLine two\n\n\n\nNext <b>para</b>\u0007' });
  assert.deepEqual(ok, { ok: true, subject: 'Market closed today', body: 'Line one\nLine two\n\nNext <b>para</b>' });
  const bad = cleanMessage({ subject: 'x', body: 'short' });
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.deepEqual(bad.errors.map((issue) => issue.path), ['subject', 'body']);
  assert.equal(cleanMessage({ subject: 'Fine subject', body: 'y'.repeat(3001) }).ok, false);
  assert.equal(cleanMessage({ subject: undefined, body: null }).ok, false);
});

test('sender name cannot break out of the From header', () => {
  assert.equal(senderName('Townshend "Best" Market <x@y.z>\r\nBcc: a@b.c'), 'Townshend Best Market x y.z Bcc a b.c via Farmer Markets');
  assert.equal(senderName('  '), 'Farmer Markets');
  assert.equal(fromHeader('Farmer Markets <hello@example.org>', 'Elm Market via Farmer Markets'), 'Elm Market via Farmer Markets <hello@example.org>');
  assert.equal(fromHeader('hello@example.org', 'Elm Market'), 'Elm Market <hello@example.org>');
});

test('starters are ready to send as written and use no dashes', () => {
  for (const starter of MESSAGE_STARTERS) {
    const cleaned = cleanMessage({ subject: starter.subject('Elm Street Market'), body: starter.body('Elm Street Market') });
    assert.equal(cleaned.ok, true, starter.id);
    assert.doesNotMatch(`${starter.label} ${starter.hint} ${starter.subject('M')} ${starter.body('M')}`, /[–—]/);
    assert.notEqual(parseAudience(starter.audience), null);
  }
});

test('daily limits and repeats', () => {
  const now = new Date('2026-12-08T12:00:00Z');
  const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
  const next = { subject: 'Hello', body: 'Hello vendors', recipientCount: 10, createdAt: now };
  assert.equal(sendingLimit([], next), null);
  assert.match(sendingLimit([{ subject: 'Hello', body: 'Hello vendors', recipientCount: 10, createdAt: ago(5) }], next) ?? '', /few minutes ago/);
  assert.equal(sendingLimit([{ subject: 'Hello', body: 'Hello vendors', recipientCount: 10, createdAt: ago(30) }], next), null);
  const full = Array.from({ length: DAILY_MESSAGE_CAP }, (_, index) => ({ subject: `S${index}`, body: 'b', recipientCount: 1, createdAt: ago(60 + index) }));
  assert.match(sendingLimit(full, next) ?? '', /messages a day/);
  // Yesterday's messages do not count.
  assert.equal(sendingLimit(full.map((row) => ({ ...row, createdAt: ago(25 * 60) })), next), null);
  assert.match(sendingLimit([{ subject: 'Big', body: 'b', recipientCount: DAILY_RECIPIENT_CAP - 5, createdAt: ago(90) }], next) ?? '', /vendors a day/);
});

test('delivery status only moves forward', () => {
  assert.equal(nextDeliveryStatus('queued', 'sent'), 'sent');
  assert.equal(nextDeliveryStatus('sent', 'delivered'), 'delivered');
  assert.equal(nextDeliveryStatus('delivered', 'opened'), 'opened');
  // Late and repeated events change nothing.
  assert.equal(nextDeliveryStatus('opened', 'delivered'), 'opened');
  assert.equal(nextDeliveryStatus('delivered', 'sent'), 'delivered');
  assert.equal(nextDeliveryStatus('opened', 'bounced'), 'opened');
  assert.equal(nextDeliveryStatus('delivered', 'bounced'), 'bounced');
  assert.equal(nextDeliveryStatus('bounced', 'delivered'), 'bounced');
  assert.equal(nextDeliveryStatus('bounced', 'opened'), 'opened');
  assert.equal(nextDeliveryStatus('sent', 'complained'), 'sent');
  assert.equal(nextDeliveryStatus('not_emailed', 'delivered'), 'not_emailed');
});

test('webhook event types and counts', () => {
  assert.equal(deliveryEventFrom('email.delivered'), 'delivered');
  assert.equal(deliveryEventFrom('email.clicked'), 'opened');
  assert.equal(deliveryEventFrom('email.complained'), 'complained');
  assert.equal(deliveryEventFrom('contact.created'), null);
  assert.deepEqual(deliveryCounts(['sent', 'delivered', 'opened', 'bounced', 'failed', 'not_emailed', 'queued', 'mystery']), {
    total: 8,
    sent: 4,
    delivered: 2,
    opened: 1,
    bounced: 2,
    notEmailed: 1,
    queued: 2,
  });
});

test('webhook signatures', () => {
  const secret = `whsec_${Buffer.from('a test signing secret').toString('base64')}`;
  const payload = '{"type":"email.delivered"}';
  const now = 1_800_000_000_000;
  const timestamp = String(now / 1000);
  const good = `v1,${signWebhook(secret, 'msg_1', timestamp, payload)}`;
  const check = (over: Partial<Parameters<typeof verifyWebhook>[0]>) => verifyWebhook({ secret, id: 'msg_1', timestamp, signature: good, payload, now, ...over });
  assert.equal(check({}), true);
  // Svix sends several signatures while a secret is being rotated.
  assert.equal(check({ signature: `v1,AAAA ${good}` }), true);
  assert.equal(check({ payload: '{"type":"email.bounced"}' }), false);
  assert.equal(check({ id: 'msg_2' }), false);
  assert.equal(check({ secret: `whsec_${Buffer.from('another secret').toString('base64')}` }), false);
  assert.equal(check({ signature: null }), false);
  assert.equal(check({ signature: good.replace('v1,', 'v2,') }), false);
  // A captured request replayed ten minutes later is refused.
  assert.equal(check({ now: now + 10 * 60 * 1000 }), false);
  assert.equal(check({ timestamp: 'soon' }), false);
  assert.equal(check({ secret: '' }), false);
});
