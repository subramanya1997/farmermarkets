import assert from 'node:assert/strict';
import test from 'node:test';

const config = await import('./next.config.ts');

test('farmermarkets.vercel.app redirects to www.farmermarkets.app', async () => {
  const redirects = await config.default.redirects!();
  
  // Find the vercel.app redirect (should be first)
  const vercelRedirect = redirects[0];
  
  assert.ok(vercelRedirect, 'Vercel redirect should exist');
  assert.equal(vercelRedirect.permanent, true, 'Redirect should be permanent (308)');
  assert.ok(vercelRedirect.has, 'Redirect should have conditions');
  
  // Check host condition
  const hostCondition = vercelRedirect.has!.find((h) => h.type === 'host');
  assert.ok(hostCondition, 'Should have host condition');
  assert.equal(hostCondition?.value, 'farmermarkets.vercel.app', 'Host should be farmermarkets.vercel.app');
  
  // Check destination
  assert.equal(
    vercelRedirect.destination,
    'https://www.farmermarkets.app/:path*',
    'Destination should preserve path'
  );
  
  // Verify source pattern excludes /api/*
  assert.equal(
    vercelRedirect.source,
    '/:path((?!api/.*).*)*',
    'Source should exclude /api/* routes'
  );
});

test('API routes are excluded from vercel.app redirect', async () => {
  const redirects = await config.default.redirects!();
  const vercelRedirect = redirects[0];
  
  // The source pattern should not match API routes
  const sourcePattern = vercelRedirect.source;
  
  // Test that the pattern explicitly excludes /api/*
  assert.match(sourcePattern, /\(\?\!api/, 'Source should contain negative lookahead for api/');
});

test('existing redirects are preserved', async () => {
  const redirects = await config.default.redirects!();
  
  // Check that the opengraph-image redirect still exists
  const ogRedirect = redirects.find((r) => r.source === '/markets/:slug/opengraph-image');
  assert.ok(ogRedirect, 'Opengraph image redirect should exist');
  assert.equal(ogRedirect.destination, '/markets/:slug/card');
  assert.equal(ogRedirect.permanent, true);
  
  // Check that geo redirects exist
  const farmersMarketsRedirect = redirects.find((r) => r.source === '/farmers-markets');
  assert.ok(farmersMarketsRedirect, 'Farmers markets base redirect should exist');
  assert.equal(farmersMarketsRedirect.destination, '/markets');
});

test('vercel.app hosts get X-Robots-Tag noindex header', async () => {
  const headers = await config.default.headers!();
  
  assert.ok(headers.length > 0, 'Should have headers configured');
  
  const vercelHeader = headers.find((h) => {
    const hostCondition = h.has?.find((cond) => cond.type === 'host');
    return hostCondition && hostCondition.value === '.*\\.vercel\\.app';
  });
  
  assert.ok(vercelHeader, 'Should have header rule for *.vercel.app');
  assert.equal(vercelHeader.source, '/:path*', 'Should match all paths');
  
  const robotsHeader = vercelHeader.headers.find((h) => h.key === 'X-Robots-Tag');
  assert.ok(robotsHeader, 'Should have X-Robots-Tag header');
  assert.equal(robotsHeader.value, 'noindex, nofollow', 'Should set noindex, nofollow');
});

test('www.farmermarkets.app is not affected by vercel.app header rule', async () => {
  const headers = await config.default.headers!();
  
  // The host pattern .*\.vercel\.app should not match www.farmermarkets.app
  const vercelHeaderRule = headers.find((h) => {
    const hostCondition = h.has?.find((cond) => cond.type === 'host');
    return hostCondition && hostCondition.value === '.*\\.vercel\\.app';
  });
  
  assert.ok(vercelHeaderRule, 'Header rule should exist');
  assert.ok(vercelHeaderRule.has, 'Should have conditions');
  
  // Verify the pattern
  const hostCondition = vercelHeaderRule.has.find((cond) => cond.type === 'host');
  assert.ok(hostCondition, 'Should have host condition');
  
  const hostPattern = hostCondition.value;
  const wwwDomain = 'www.farmermarkets.app';
  
  // Test the regex pattern
  const regex = new RegExp(hostPattern);
  assert.equal(
    regex.test(wwwDomain),
    false,
    'www.farmermarkets.app should not match the *.vercel.app pattern'
  );
  
  // Test that preview deployments would match
  assert.equal(
    regex.test('farmermarkets-abc123.vercel.app'),
    true,
    'Preview deployments should match'
  );
  
  // Test that production vercel.app matches
  assert.equal(
    regex.test('farmermarkets.vercel.app'),
    true,
    'Production vercel.app should match'
  );
});
