import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTable, buildRoster, guessMapping } from './rosterImport.ts';

test('a bad first address stays visible in a headerless list', () => {
  for (const row of ['Bay Farm,bad-address', 'Bay Farm,', 'Bay Farm,bad@']) {
    const table = parseTable(row + '\nCreek Farm,b@farm.example');
    assert.equal(table.hadHeader, false);
    const result = buildRoster(table, guessMapping(table));
    assert.equal(result.problems[0]?.row, 1);
    assert.equal(result.rows[0]?.email, 'b@farm.example');
  }
});

test('contact email headings are detected without dropping a real address', () => {
  const table = parseTable('Business Name,Contact E-mail Address\nHill,a@farm.example');
  assert.equal(table.hadHeader, true);
  assert.deepEqual(guessMapping(table), ['name', 'email']);
  assert.equal(parseTable('Name,a@farm.example\nHill,b@farm.example').hadHeader, false);
});

test('an invalid first address in a one-column paste is reported', () => {
  const table = parseTable('bad-email\nb@farm.example');
  const result = buildRoster(table, guessMapping(table));
  assert.deepEqual(result.problems.map(({ row, value }) => [row, value]), [[1, 'bad-email']]);
});
