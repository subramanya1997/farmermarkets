import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readStateMapPoints, stateMapPointsUrl } from './stateMapPoints.ts';

test('a state map reads its dots from one address per state', () => {
  assert.equal(stateMapPointsUrl('new-york'), '/api/states/new-york/map-points');
});

test('rows become places, and a city that never resolved is an empty name', () => {
  assert.deepEqual(
    readStateMapPoints([
      ['a-market', 'A Market', 'Austin', 30.25, -97.75],
      ['b-market', 'B Market', '', 32.78, -96.8],
    ]),
    [
      { slug: 'a-market', name: 'A Market', city: 'Austin', lat: 30.25, lon: -97.75 },
      { slug: 'b-market', name: 'B Market', city: '', lat: 32.78, lon: -96.8 },
    ]
  );
  assert.deepEqual(readStateMapPoints([]), []);
});

test('anything that is not a list of dots is refused whole', () => {
  assert.equal(readStateMapPoints({ error: 'Unknown state' }), null);
  assert.equal(readStateMapPoints([['a-market', 'A Market', 'Austin', '30.25', -97.75]]), null);
  assert.equal(readStateMapPoints([{ slug: 'a-market' }]), null);
  assert.equal(readStateMapPoints(null), null);
});
