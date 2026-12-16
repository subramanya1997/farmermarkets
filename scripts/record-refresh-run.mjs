#!/usr/bin/env node

/**
 * Log one run of the official data refresh in `data/sources/refresh_runs.json`.
 *
 * The manifest only says when the last good snapshot was made: a run that
 * fails before the commit leaves nothing behind, which is how two failed
 * months looked the same as no runs at all. The refresh workflow calls this
 * at the end of every run, and GET /api/bot/data-refresh reads the file
 * (docs/review-bot.md). It only writes the log; it never touches market data.
 *
 * Run by `.github/workflows/update-government-markets.yml`, with no install:
 *
 *   node scripts/record-refresh-run.mjs --status success
 *   STEPS='${{ toJSON(steps) }}' node scripts/record-refresh-run.mjs \
 *     --status failed --log-file "$RUNNER_TEMP/step.log"
 *
 * A successful run whose manifest says `partial` (a source was down and its
 * last good records were kept) is logged as `partial`.
 */

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const RUNS_FILE = 'data/sources/refresh_runs.json';
const MANIFEST_FILE = 'data/sources/government_markets.manifest.json';
const MAX_RUNS = 24;
const MAX_ERROR = 500;
const STATUSES = ['success', 'failed', 'cancelled'];

/** The line of a step's output that says what went wrong. */
export function errorFrom(log) {
  const lines = String(log ?? '')
    .replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    // Bun repeats the exit code after the real error.
    .filter((line) => !/^error: script ".*" exited with code/.test(line));
  const named = lines.filter((line) => /^(\w*Error\b|error\b|::error::|not ok\b|✖)/i.test(line));
  const line = named.at(-1) ?? lines.at(-1);
  return line ? line.replace(/^::error::/, '').slice(0, MAX_ERROR) : null;
}

/** The first step that failed, from the workflow's `toJSON(steps)`. Only steps with an id are in it. */
export function failedStep(steps) {
  const failed = Object.entries(steps ?? {}).find(([, step]) => ['failure', 'cancelled'].includes(step?.outcome));
  return failed ? failed[0] : null;
}

/** The log with this run added. Logging the same run again replaces its entry. */
export function addRun(log, run) {
  const ok = run.status === 'success' || run.status === 'partial';
  const repeat = log.runs.find((entry) => entry.run_url && entry.run_url === run.run_url);
  const countedAsFailure = repeat && !['success', 'partial'].includes(repeat.status);
  return {
    schema_version: 1,
    last_success: ok ? run : log.last_success,
    failures_since_success: ok ? 0 : log.failures_since_success + (countedAsFailure ? 0 : 1),
    runs: [run, ...log.runs.filter((entry) => entry !== repeat)].slice(0, MAX_RUNS),
  };
}

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

function parseArguments(argv) {
  const options = { status: undefined, logFile: undefined };
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === '--status') options.status = argv[++index];
    else if (argv[index] === '--log-file') options.logFile = argv[++index];
    else throw new Error(`Unknown argument: ${argv[index]}`);
  }
  if (!STATUSES.includes(options.status)) throw new Error(`--status must be one of ${STATUSES.join(', ')}`);
  return options;
}

async function main(env = process.env) {
  const { status, logFile } = parseArguments(process.argv.slice(2));
  const root = process.cwd();
  const runsPath = path.join(root, RUNS_FILE);
  const log = await readJson(runsPath, { schema_version: 1, last_success: null, failures_since_success: 0, runs: [] });
  const finishedAt = new Date().toISOString();
  const failed = status !== 'success';
  const output = failed && logFile ? await fs.readFile(logFile, 'utf8').catch(() => '') : '';
  const manifest = failed ? null : await readJson(path.join(root, MANIFEST_FILE), null);
  const run = {
    status: manifest?.status === 'partial' ? 'partial' : status,
    trigger: env.GITHUB_EVENT_NAME ?? 'manual',
    started_at: env.REFRESH_STARTED_AT || finishedAt,
    finished_at: finishedAt,
    failed_step: failed ? failedStep(JSON.parse(env.STEPS || '{}')) : null,
    error: failed ? errorFrom(output) : null,
    run_url: env.GITHUB_RUN_ID ? `${env.GITHUB_SERVER_URL}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : null,
  };
  await fs.writeFile(runsPath, `${JSON.stringify(addRun(log, run), null, 2)}\n`, 'utf8');
  console.log(`logged a ${run.status} refresh run${run.error ? `: ${run.error}` : ''}`);
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.stack : error);
    process.exitCode = 1;
  });
}
