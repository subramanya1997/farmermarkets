import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { RUNS_FILE, addRun, errorFrom, failedStep } from './record-refresh-run.mjs';

const SCRIPT = fileURLToPath(new URL('./record-refresh-run.mjs', import.meta.url));
const run = (status, n) => ({ status, trigger: 'schedule', started_at: '', finished_at: `2026-12-0${n}`, failed_step: null, error: null, run_url: `https://example.test/${n}` });
const EMPTY = { last_success: null, failures_since_success: 0, runs: [] };

test('errorFrom finds the real error, not the exit code line after it', () => {
  // From the December 1, 2026 run.
  const log = [
    'editorial override skipped: missing on market gov:x:79',
    '      throw new Error(`${label} is named`);',
    '\u001b[31mError: merged market gov:x:1 is named "A", expected "a"\u001b[0m',
    '    at main (scripts/build.mjs:1:1)',
    'error: script "data:consolidate" exited with code 1',
  ].join('\n');
  assert.equal(errorFrom(log), 'Error: merged market gov:x:1 is named "A", expected "a"');
  assert.equal(errorFrom('::error::ny failed 2 refreshes in a row'), 'ny failed 2 refreshes in a row');
  assert.equal(errorFrom('no keyword here\nlast words\n'), 'last words');
  assert.equal(errorFrom(''), null);
  assert.equal(errorFrom(`Error: ${'x'.repeat(900)}`).length, 500);
});

test('failedStep names the first step that failed', () => {
  assert.equal(failedStep({ install: { outcome: 'success' }, fetch: { outcome: 'failure' }, test: { outcome: 'skipped' } }), 'fetch');
  assert.equal(failedStep({}), null);
});

test('addRun counts failures since the last success and starts over on a good run', () => {
  let log = addRun(EMPTY, run('success', 1));
  log = addRun(log, run('failed', 2));
  log = addRun(log, run('cancelled', 3));
  assert.equal(log.failures_since_success, 2);
  assert.equal(log.last_success.finished_at, '2026-12-01');
  assert.deepEqual(log.runs.map((entry) => entry.status), ['cancelled', 'failed', 'success']);
  log = addRun(log, run('partial', 4));
  assert.equal(log.failures_since_success, 0);
  assert.equal(log.last_success.status, 'partial');
});

test('a run logged as good and then failed by its last check is one entry', () => {
  const log = addRun(addRun(EMPTY, run('success', 1)), run('failed', 1));
  assert.deepEqual(log.runs.map((entry) => entry.status), ['failed']);
  assert.equal(log.failures_since_success, 1);
  assert.equal(addRun(log, run('failed', 1)).failures_since_success, 1);
});

test('the command writes the log the workflow commits', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'refresh-runs-'));
  try {
    mkdirSync(path.join(root, 'data/sources'), { recursive: true });
    writeFileSync(path.join(root, 'step.log'), 'Error: feed is down\n');
    writeFileSync(path.join(root, 'data/sources/government_markets.manifest.json'), '{"status":"partial"}');
    const env = {
      PATH: process.env.PATH,
      STEPS: '{"fetch":{"outcome":"failure","conclusion":"failure","outputs":{}}}',
      GITHUB_EVENT_NAME: 'schedule',
      GITHUB_SERVER_URL: 'https://github.com',
      GITHUB_REPOSITORY: 'o/r',
      GITHUB_RUN_ID: '7',
      REFRESH_STARTED_AT: '2027-01-01T08:17:00Z',
    };
    const read = () => JSON.parse(readFileSync(path.join(root, RUNS_FILE), 'utf8'));
    execFileSync(process.execPath, [SCRIPT, '--status', 'failed', '--log-file', 'step.log'], { cwd: root, env });
    assert.partialDeepStrictEqual(read().runs[0], {
      status: 'failed', trigger: 'schedule', started_at: '2027-01-01T08:17:00Z', failed_step: 'fetch', error: 'Error: feed is down', run_url: 'https://github.com/o/r/actions/runs/7',
    });
    execFileSync(process.execPath, [SCRIPT, '--status', 'success'], { cwd: root, env: { ...env, GITHUB_RUN_ID: '8' } });
    assert.equal(read().runs[0].status, 'partial');
    assert.equal(read().failures_since_success, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
