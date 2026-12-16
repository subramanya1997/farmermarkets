/**
 * The answer of `GET /api/bot/data-refresh` (docs/review-bot.md), shaped from
 * three committed files: the two snapshots' manifests and the run log that
 * scripts/record-refresh-run.mjs keeps. Pure, so tests pass their own files.
 */

export interface RefreshRun {
  status: string;
  trigger: string;
  started_at: string;
  finished_at: string;
  failed_step: string | null;
  error: string | null;
  run_url: string | null;
}

export interface RefreshLog {
  last_success: RefreshRun | null;
  failures_since_success: number;
  runs: RefreshRun[];
}

/** `scripts/update-government-markets.mjs` writes it; the optional fields are missing from older files. */
export interface GovernmentManifest {
  generated_at: string;
  status: string;
  consecutive_partial_runs?: number;
  record_count: number;
  sources: {
    id: string;
    name: string;
    publisher: string;
    country: string;
    region?: string | null;
    status: string;
    record_count: number;
    previous_record_count?: number;
    retrieved_at: string | null;
    last_attempted_at?: string;
    consecutive_failures?: number;
    error?: string;
  }[];
  disabled_sources?: { id: string; name: string; disabled_reason?: string }[];
}

export interface LegacyManifest {
  retrieved_at: string;
  record_count: number;
  note?: string;
}

export function buildDataRefreshStatus(input: { government: GovernmentManifest; legacy: LegacyManifest; log: RefreshLog; now: Date }) {
  const { government, legacy, log, now } = input;
  const lastRun = log.runs[0] ?? null;
  const lastFailure = log.runs.find((run) => run.status === 'failed' || run.status === 'cancelled') ?? null;
  return {
    ok: true as const,
    generated_at: now.toISOString(),
    official: {
      failing: log.failures_since_success > 0,
      last_success_at: log.last_success?.finished_at ?? null,
      last_attempt_at: lastRun?.started_at ?? null,
      last_attempt_status: lastRun?.status ?? null,
      failures_since_success: log.failures_since_success,
      /** The newest failure, kept after a later run succeeds; `failing` says whether it still matters. */
      last_error: lastFailure
        ? { at: lastFailure.finished_at, step: lastFailure.failed_step, message: lastFailure.error, run_url: lastFailure.run_url }
        : null,
      snapshot: {
        generated_at: government.generated_at,
        status: government.status,
        listing_count: government.record_count,
        consecutive_partial_runs: government.consecutive_partial_runs ?? null,
      },
      sources: government.sources.map((source) => ({
        id: source.id,
        name: source.name,
        publisher: source.publisher,
        country: source.country,
        region: source.region ?? null,
        status: source.status,
        last_retrieved_at: source.retrieved_at,
        last_attempted_at: source.last_attempted_at ?? null,
        listing_count: source.record_count,
        previous_listing_count: source.previous_record_count ?? null,
        consecutive_failures: source.consecutive_failures ?? null,
        error: source.error ?? null,
      })),
      disabled_sources: (government.disabled_sources ?? []).map((source) => ({ id: source.id, name: source.name, reason: source.disabled_reason ?? null })),
      recent_runs: log.runs,
    },
    // Refreshed by a person from their own machine (docs/data-refresh.md), so
    // only a finished refresh is ever recorded: attempts are not known.
    usda: {
      refreshed_by: 'hand' as const,
      last_success_at: legacy.retrieved_at,
      last_attempt_at: null,
      last_error: null,
      listing_count: legacy.record_count,
      note: legacy.note ?? null,
    },
  };
}
