import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRoster, cleanEmail, guessMapping, guessProducts, parseTable, rosterRowsSchema, MAX_ROSTER_ROWS } from './rosterImport.ts';
import { canDropOwner, roleCan } from './marketRoles.ts';

test('a spreadsheet paste with a header maps itself', () => {
  const table = parseTable(
    'Business Name\tContact\tEmail Address\tProducts\tPhone\n' +
      'Green Acres Farm\tPat Lee\tpat@greenacres.example\tVegetables, eggs\t555-0100\n' +
      'Sweet Rise Bakery\tSam Roe\tSAM@sweetrise.example\tBread and pastries\t\n',
  );
  assert.equal(table.hadHeader, true);
  assert.equal(table.rows.length, 2);
  const mapping = guessMapping(table);
  assert.deepEqual(mapping, ['name', 'keep', 'email', 'products', 'keep']);
  const built = buildRoster(table, mapping);
  assert.equal(built.problems.length, 0);
  assert.deepEqual(built.rows[0], {
    email: 'pat@greenacres.example',
    name: 'Green Acres Farm',
    products: ['fresh_produce', 'eggs'],
    details: { 'What they sell': 'Vegetables, eggs', Contact: 'Pat Lee', Phone: '555-0100' },
  });
  assert.equal(built.rows[1].email, 'sam@sweetrise.example');
  assert.deepEqual(built.rows[1].products, ['baked_goods']);
});

test('a CSV with quoted commas and no header still finds the email and the name', () => {
  const table = parseTable('"Smith, Jones Orchard",orders@smithjones.example\nHoney Hill,bees@honeyhill.example\n');
  assert.equal(table.hadHeader, false);
  const mapping = guessMapping(table);
  assert.deepEqual(mapping, ['name', 'email']);
  const built = buildRoster(table, mapping);
  assert.equal(built.rows[0].name, 'Smith, Jones Orchard');
  assert.deepEqual(built.rows[1].products, ['honey']);
});

test('a bare list of addresses is a roster too', () => {
  const table = parseTable('a@farm.example\nb@farm.example\n');
  assert.deepEqual(guessMapping(table), ['email']);
  assert.equal(buildRoster(table, ['email']).rows.length, 2);
});

test('bad rows are reported, not sent', () => {
  const table = parseTable('Name,Email\nA,not-an-email\nB,\nC,c@farm.example\nD,C@farm.example\n');
  const built = buildRoster(table, guessMapping(table));
  assert.deepEqual(
    built.rows.map((row) => row.email),
    ['c@farm.example'],
  );
  assert.deepEqual(
    built.problems.map((problem) => [problem.row, problem.reason]),
    [
      [1, 'Email address does not look right'],
      [2, 'No email address'],
      [4, 'Same email as a row above'],
    ],
  );
});

test('an import is capped and says how many rows are left', () => {
  const lines = Array.from({ length: MAX_ROSTER_ROWS + 7 }, (_, index) => `Farm ${index},farm${index}@farm.example`);
  const table = parseTable(`Name,Email\n${lines.join('\n')}`);
  const built = buildRoster(table, guessMapping(table));
  assert.equal(built.rows.length, MAX_ROSTER_ROWS);
  assert.equal(built.overflow, 7);
});

test('emails are cleaned and products guessed from plain words', () => {
  assert.equal(cleanEmail(' Pat Lee <Pat@Farm.example>, '), 'pat@farm.example');
  assert.equal(cleanEmail('mailto:pat@farm.example'), 'pat@farm.example');
  assert.deepEqual(guessProducts('goat cheese, jam and cut flowers'), ['dairy', 'flowers', 'preserves']);
  assert.deepEqual(guessProducts('extra virgin olive oil and balsamic vinegar'), ['oils_vinegars']);
  assert.deepEqual(guessProducts(''), []);
});

test('the server schema rejects what the browser should never send', () => {
  assert.equal(rosterRowsSchema.safeParse([]).success, false);
  assert.equal(rosterRowsSchema.safeParse([{ email: 'nope', name: '', products: [], details: {} }]).success, false);
  assert.equal(rosterRowsSchema.safeParse([{ email: 'a@farm.example', name: 'A', products: ['gold'], details: {} }]).success, false);
  const ok = rosterRowsSchema.safeParse([{ email: ' A@Farm.example ', name: '  A  Farm ', products: ['eggs'], details: { Phone: '1' } }]);
  assert.equal(ok.success, true);
  assert.deepEqual(ok.data?.[0], { email: 'a@farm.example', name: 'A Farm', products: ['eggs'], details: { Phone: '1' } });
});

test('roles: helpers look, managers manage, only owners touch the team', () => {
  assert.equal(roleCan('helper', 'view'), true);
  assert.equal(roleCan('helper', 'market_day'), true);
  assert.equal(roleCan('helper', 'manage'), false);
  assert.equal(roleCan('manager', 'manage'), true);
  assert.equal(roleCan('manager', 'team'), false);
  assert.equal(roleCan('owner', 'team'), true);
  assert.equal(roleCan(null, 'view'), false);
  assert.equal(canDropOwner('owner', 1), false);
  assert.equal(canDropOwner('owner', 2), true);
  assert.equal(canDropOwner('helper', 1), true);
});
