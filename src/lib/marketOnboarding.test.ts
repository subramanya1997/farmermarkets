import test from 'node:test';
import assert from 'node:assert/strict';
import { addressMatches, canadianAddress, lookupAddress, startingPin } from './addressPin.ts';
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

test('map lookup combines street and locality once, with Canadian postal codes routed separately', () => {
  assert.equal(lookupAddress('350 Fifth Avenue', 'New York', 'NY', '10118'), '350 Fifth Avenue, New York, NY 10118');
  assert.equal(lookupAddress('350 Fifth Avenue, New York, NY 10118, USA', 'New York', 'NY', '10118'), '350 Fifth Avenue, New York, NY 10118');
  assert.equal(lookupAddress('', 'New York', 'NY', '10118'), '');
  assert.ok(canadianAddress('111 Wellington St, Ottawa, ON K1A 0A9'));
  assert.ok(canadianAddress('111 Wellington St, Ottawa, Ontario'));
  assert.ok(!canadianAddress('350 Fifth Avenue, New York, NY 10118'));
});

test('street matches preserve longitude and latitude order and ignore area centers and invalid points', () => {
  const match = { matchedAddress: '350 5TH AVE, NEW YORK, NY, 10118', coordinates: { x: -73.985, y: 40.748 } };
  const us = addressMatches({ result: { addressMatches: [match, { ...match, coordinates: { x: 0, y: 0 } }] } }, false);
  assert.deepEqual(us, [{ label: match.matchedAddress, pin: { lat: 40.748, lon: -73.985 } }]);
  const street = { title: '111 Wellington Street, Ottawa', type: 'model.Street', geometry: { type: 'Point', coordinates: [-75.699, 45.423] } };
  const ca = addressMatches([street, { ...street, type: 'model.Geoname' }, { ...street, title: 'Wellington Street' }], true);
  assert.deepEqual(ca, [{ label: street.title, pin: { lat: 45.423, lon: -75.699 } }]);
  assert.deepEqual(addressMatches(null, true), []);
  assert.deepEqual(addressMatches({}, false), []);
});

test('address lookup seeds the editable pin directly without guessing between locations', () => {
  const first = { label: 'MAIN ST, CA, 95066', pin: { lat: 37.05, lon: -122.03 } };
  const other = { label: 'MAIN ST, CA, 95006', pin: { lat: 37.12, lon: -122.12 } };
  assert.deepEqual(startingPin('Main St, CA 95006', [first]), first.pin);
  assert.deepEqual(startingPin('Main St, CA 95006', [first, other]), other.pin);
  assert.equal(startingPin('Main St, CA', [first, other]), undefined);
  assert.equal(startingPin('Unknown address', []), undefined);
});
