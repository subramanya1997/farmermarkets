import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RULE_PRESETS,
  checklistForProducts,
  expiryReminderKind,
  isoWeek,
  presetItem,
  requirementApplies,
  requirementState,
  vendorBuckets,
  worstBucket,
} from './complianceRules.ts';
import { checklistItemSchema, checklistSchema, readChecklist } from './vendorProfile.ts';

const TODAY = '2026-12-08';
const sent = (status: 'pending' | 'approved' | 'rejected', expiresOn: string | null = null, sentAt = new Date('2026-11-01T00:00:00Z')) => ({ status, expiresOn, sentAt });

test('a rule with no products is for everyone; otherwise only for vendors selling one of them', () => {
  assert.equal(requirementApplies({}, []), true);
  assert.equal(requirementApplies({ applies_to: [] }, ['eggs']), true);
  assert.equal(requirementApplies({ applies_to: ['eggs', 'meat'] }, ['baked_goods']), false);
  assert.equal(requirementApplies({ applies_to: ['eggs', 'meat'] }, ['baked_goods', 'meat']), true);
});

test('checklists saved before rules by product stay valid and apply to everyone', () => {
  const old = readChecklist([{ id: 'liability-insurance', label: 'Liability insurance', required: true }], { accepting: true });
  assert.equal(old.items.length, 1);
  assert.equal(checklistForProducts(old, []).items.length, 1);
  assert.equal(checklistForProducts(old, ['wine']).items.length, 1);
});

test('a vendor sees only the rules for what they sell', () => {
  const checklist = readChecklist(
    [
      { id: 'liability-insurance', label: 'Liability insurance', required: true },
      { id: 'egg-license', label: 'Egg handler registration', required: true, applies_to: ['eggs'] },
    ],
    {},
  );
  assert.deepEqual(checklistForProducts(checklist, ['baked_goods']).items.map((item) => item.id), ['liability-insurance']);
  assert.deepEqual(checklistForProducts(checklist, ['eggs']).items.map((item) => item.id), ['liability-insurance', 'egg-license']);
});

test('how one requirement stands', () => {
  const required = { required: true };
  assert.equal(requirementState(required, null, TODAY), 'missing');
  assert.equal(requirementState({ required: false }, null, TODAY), 'optional');
  assert.equal(requirementState(required, sent('rejected'), TODAY), 'sent_back');
  assert.equal(requirementState(required, sent('pending'), TODAY), 'waiting');
  assert.equal(requirementState(required, sent('approved'), TODAY), 'ok');
  assert.equal(requirementState(required, sent('approved', '2026-12-07'), TODAY), 'expired');
  // Good through the day it expires.
  assert.equal(requirementState(required, sent('approved', TODAY), TODAY), 'expiring');
  assert.equal(requirementState(required, sent('approved', '2027-01-07'), TODAY), 'expiring');
  assert.equal(requirementState(required, sent('approved', '2027-01-08'), TODAY), 'ok');
  // An expired document is expired even while it waits for review.
  assert.equal(requirementState(required, sent('pending', '2026-01-01'), TODAY), 'expired');
  assert.equal(requirementState({ required: true, needs_expiry: true }, sent('approved'), TODAY), 'needs_date');
});

test('asking for a new copy stays open until the vendor sends one', () => {
  const item = { required: true };
  const asked = new Date('2026-12-01T00:00:00Z');
  assert.equal(requirementState(item, sent('approved', null, new Date('2026-11-01T00:00:00Z')), TODAY, asked), 'asked');
  assert.equal(requirementState(item, sent('pending', null, new Date('2026-12-02T00:00:00Z')), TODAY, asked), 'waiting');
});

test('a vendor shows under every problem they have, worst first, or as all good', () => {
  assert.deepEqual(vendorBuckets(['ok', 'expiring', 'expired', 'missing']), ['expired', 'missing', 'expiring']);
  assert.equal(worstBucket(['ok', 'waiting', 'needs_date']), 'missing');
  assert.deepEqual(vendorBuckets(['ok', 'optional']), ['ok']);
  assert.deepEqual(vendorBuckets([]), ['ok']);
});

test('reminders at 30 days, 7 days and the day of, with catch-up', () => {
  assert.equal(expiryReminderKind('2027-01-08', TODAY), null); // 31 days
  assert.equal(expiryReminderKind('2027-01-07', TODAY), 'expiry-30');
  assert.equal(expiryReminderKind('2026-12-16', TODAY), 'expiry-30'); // 8 days
  assert.equal(expiryReminderKind('2026-12-15', TODAY), 'expiry-7');
  assert.equal(expiryReminderKind('2026-12-09', TODAY), 'expiry-7');
  assert.equal(expiryReminderKind(TODAY, TODAY), 'expiry-0');
  assert.equal(expiryReminderKind('2026-12-05', TODAY), 'expiry-0'); // a run that was missed
  assert.equal(expiryReminderKind('2026-12-04', TODAY), null);
});

test('ISO weeks', () => {
  assert.equal(isoWeek('2026-12-08'), '2026-W50');
  assert.equal(isoWeek('2027-01-01'), '2026-W53');
  assert.equal(isoWeek('2027-01-04'), '2027-W01');
});

test('every preset is a valid checklist item with a unique id', () => {
  const items = RULE_PRESETS.map(presetItem);
  for (const item of items) assert.ok(checklistItemSchema.safeParse(item).success, item.id);
  assert.equal(new Set(items.map((item) => item.id)).size, items.length);
  assert.ok(checklistSchema.safeParse({ items: items.slice(0, 20), settings: { accepting: true, intro: '' } }).success);
  for (const id of ['liability-insurance', 'sellers-permit', 'health-permit', 'producer-certificate', 'organic-certificate', 'cottage-food-permit', 'business-license']) {
    assert.ok(items.some((item) => item.id === id), id);
  }
});
