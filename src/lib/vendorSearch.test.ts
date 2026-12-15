import assert from 'node:assert/strict';
import test from 'node:test';
import { PRODUCT_LABELS } from '../components/organizer/editor/labels.ts';
import { DIRECTORY_PRODUCT_CODES } from './directoryVendorRules.ts';
import { PRODUCT_CODES } from './listingEdits.ts';

test('oils and vinegars is a vendor product category with a stable id', () => {
  assert.ok(PRODUCT_CODES.includes('oils_vinegars'));
  assert.ok(DIRECTORY_PRODUCT_CODES.includes('oils_vinegars'));
  assert.equal(PRODUCT_LABELS.oils_vinegars, 'Oils & vinegars');
  assert.ok(PRODUCT_CODES.indexOf('oils_vinegars') > PRODUCT_CODES.indexOf('wine'));
});

test('every product code has one label, and the two code lists match', () => {
  for (const code of PRODUCT_CODES) {
    assert.equal(typeof PRODUCT_LABELS[code], 'string');
    assert.ok(PRODUCT_LABELS[code].length > 0);
    assert.match(code, /^[a-z_]+$/);
  }
  assert.deepEqual([...PRODUCT_CODES].sort(), [...DIRECTORY_PRODUCT_CODES].sort());
  assert.equal(new Set(PRODUCT_CODES).size, PRODUCT_CODES.length);
});

test('the category list keeps the existing ids and adds only oils and vinegars', () => {
  assert.deepEqual([...PRODUCT_CODES], [
    'fresh_produce',
    'meat',
    'dairy',
    'eggs',
    'herbs',
    'crafts',
    'prepared_food',
    'baked_goods',
    'flowers',
    'honey',
    'preserves',
    'wine',
    'oils_vinegars',
  ]);
});
