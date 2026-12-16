import test from 'node:test';
import assert from 'node:assert/strict';
import { marketQuestions, websiteWithProtocol } from './marketOnboarding.ts';
import { mergeListingEdits, parseListingEdits, type ListingEdits } from './listingEdits.ts';

const complete: ListingEdits = {
  location: { address: '12 Main St' },
  schedules: [{ weekdays: ['saturday'], opens: '08:00', closes: '12:00' }],
  about: { description: 'Local vegetables and fresh bread.' },
  contact: { websites: ['https://example.test'], emails: [], phone_numbers: [], social_profiles: [] },
};

test('an empty listing has at most four questions, a complete one has none', () => {
  assert.deepEqual(marketQuestions({}, {}), ['address', 'hours', 'website', 'description']);
  assert.deepEqual(marketQuestions(complete, {}), []);
});

test('saved answers disappear from the remaining questions before publication', () => {
  const partial = mergeListingEdits({ location: complete.location }, {
    schedules: complete.schedules,
    contact: complete.contact,
  });
  assert.deepEqual(marketQuestions(partial, {}), ['description']);
  const finished = mergeListingEdits(partial, { about: complete.about });
  assert.deepEqual(marketQuestions(finished, {}), []);
  assert.deepEqual(finished, complete);
});

test('respect source data that the weekly editor cannot prefill', () => {
  const nonweekly = { days: ['First Sunday of the month'], address: 'Town square', websites: ['market.example'], organization_description: 'Fresh food.' };
  assert.deepEqual(marketQuestions({}, nonweekly), []);
  assert.ok(!marketQuestions({}, { first_party: { operations: { schedules: [{}] } } }).includes('hours'));
  assert.ok(!marketQuestions({}, { season: 'Fridays from 9 am to noon' }).includes('hours'));
  assert.ok(marketQuestions({}, { season: 'May to October' }).includes('hours'));
});

test('skip hidden locations and weekly hours for closed markets', () => {
  assert.deepEqual(marketQuestions({ location: { suppress_map: true }, status: { value: 'temporarily_closed' } }, {}), ['website', 'description']);
});

test('accept a bare domain and preserve validation for invalid links', () => {
  assert.equal(websiteWithProtocol('  example.test  '), 'https://example.test');
  assert.equal(websiteWithProtocol('http://example.test'), 'http://example.test');
  assert.equal(websiteWithProtocol(''), '');
  for (const input of ['nonsense', 'ftp://example.test', 'not a website']) {
    const contact = { ...complete.contact, websites: [websiteWithProtocol(input)] };
    assert.equal(parseListingEdits({ contact }, { admin: true }).ok, false);
  }
});
