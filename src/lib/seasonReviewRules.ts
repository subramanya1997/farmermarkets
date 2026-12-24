import { z } from 'zod';
import type { LineStatus, SeasonDecisions, SeasonSubmission } from './seasonOffer.ts';

const lines = z.array(z.tuple([z.string(), z.enum(['pending', 'approved', 'declined'])]));
const edit = z.strictObject({
  submittedAt: z.string(),
  version: z.number().int().nonnegative(),
  dates: lines.max(366),
  products: lines.max(50),
  note: z.string().trim().max(1000),
});

/** Apply only named decisions. Keep untouched decisions even on a bulk update. */
function updateLines(keys: string[], previous: Record<string, LineStatus>, patch: [string, LineStatus][]) {
  const next = new Map(Object.entries(previous));
  const seen = new Set<string>();
  for (const [key, verdict] of patch) {
    if (seen.has(key) || !keys.includes(key) || !next.has(key)) return null;
    seen.add(key);
    next.set(key, verdict);
  }
  return Object.fromEntries(next);
}

export const STALE_REVIEW = 'This application changed. Reload to review the latest choices before saving.';

export function editSeasonReview(
  submission: Pick<SeasonSubmission, 'submittedAt'> & { request: Pick<SeasonSubmission['request'], 'dates' | 'products'> },
  previous: SeasonDecisions,
  input: unknown,
  reviewer: string,
  now: Date,
): { ok: false; error: string } | { ok: true; decisions: SeasonDecisions } {
  const parsed = edit.safeParse(input);
  if (!parsed.success) return { ok: false, error: 'Check your choices and limit the vendor note to 1,000 characters.' };
  const changes = parsed.data;
  if (changes.version !== previous.version || changes.submittedAt !== submission.submittedAt) return { ok: false, error: STALE_REVIEW };
  const dates = updateLines(submission.request.dates, previous.dates, changes.dates);
  const products = updateLines(submission.request.products, previous.products, changes.products);
  if (!dates || !products) return { ok: false, error: 'Choose each requested date or product only once.' };
  return {
    ok: true,
    decisions: { dates, products, note: changes.note, version: previous.version + 1, reviewedAt: now.toISOString(), reviewedBy: reviewer },
  };
}
