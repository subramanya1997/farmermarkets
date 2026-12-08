import test from 'node:test';
import assert from 'node:assert/strict';
import { canDropOwner, isMarketRole, roleCan } from './marketRoles.ts';

test('owners do everything, managers everything but the team, helpers only look and help', () => {
  assert.equal(roleCan('owner', 'team'), true);
  assert.equal(roleCan('owner', 'manage'), true);
  assert.equal(roleCan('manager', 'manage'), true);
  assert.equal(roleCan('manager', 'team'), false);
  assert.equal(roleCan('helper', 'view'), true);
  assert.equal(roleCan('helper', 'market_day'), true);
  assert.equal(roleCan('helper', 'manage'), false);
  assert.equal(roleCan('helper', 'team'), false);
});

test('someone who is not on the team can do nothing', () => {
  for (const permission of ['view', 'market_day', 'manage', 'team'] as const) assert.equal(roleCan(null, permission), false);
});

test('only known roles count', () => {
  assert.equal(isMarketRole('owner'), true);
  assert.equal(isMarketRole('admin'), false);
  assert.equal(isMarketRole(undefined), false);
});

test('a market keeps at least one owner', () => {
  assert.equal(canDropOwner('owner', 1), false);
  assert.equal(canDropOwner('owner', 2), true);
  assert.equal(canDropOwner('manager', 1), true);
});
