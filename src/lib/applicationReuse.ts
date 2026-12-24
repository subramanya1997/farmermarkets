import { approvedSeasonDates, type SeasonDecisions, type SeasonOffer, type SeasonRequest, type SeasonSubmission } from './seasonOffer.ts';
import { STARTER_QUESTIONS, suggestAnswers, type Answers, type SeasonQuestion } from './seasonRules.ts';

export interface ReusableApplication {
  market: string;
  products: string[];
  type: string;
  stall: string;
  answers: Answers;
}

export interface DateConflict {
  date: string;
  markets: string[];
}

interface PastAnswers {
  questions: readonly SeasonQuestion[];
  answers: unknown;
}

// Never treat a familiar id alone as permission to carry a response. In
// particular an organizer can edit a starter prompt to ask for consent.
function unchangedStarter(question: SeasonQuestion) {
  return STARTER_QUESTIONS.some(
    (q) =>
      q.id === question.id &&
      q.label === question.label &&
      q.type === question.type &&
      (q.help ?? '') === (question.help ?? '') &&
      JSON.stringify(q.options ?? []) === JSON.stringify(question.options ?? []),
  );
}

export function starterAnswers(questions: readonly SeasonQuestion[], previous: readonly PastAnswers[], configured: boolean): Answers {
  const eligible = questions.filter(
    (q) => unchangedStarter(q) && (!configured || ['starter-own-goods', 'starter-sourcing', 'starter-power'].includes(q.id)),
  );
  return suggestAnswers(
    eligible,
    previous.map((p) => ({ questions: p.questions.filter(unchangedStarter), answers: p.answers })),
  );
}

interface ApplicationSource {
  marketId: string;
  status: string;
  live: boolean;
  submission: SeasonSubmission | null;
  decisions: SeasonDecisions | null;
}

/** Rows are scoped to this vendor by the caller and ordered newest first.
 * Never send a source application or its review to the destination form. */
export function applicationHistory(
  userId: string,
  marketId: string,
  offer: SeasonOffer,
  questions: readonly SeasonQuestion[],
  sources: readonly ApplicationSource[],
  markets: ReadonlyMap<string, { id: string; name: string }>,
) {
  const reusable: ReusableApplication[] = [];
  const seen = new Set<string>();
  const available = new Set(offer.dates);
  const byDate = new Map<string, Set<string>>();
  for (const source of sources) {
    const market = markets.get(source.marketId);
    const { submission, status } = source;
    if (
      !market ||
      market.id === marketId ||
      !submission ||
      submission.userId !== userId ||
      !['approved', 'pending', 'waitlisted'].includes(status)
    )
      continue;
    const { request } = submission;
    if (source.live && status === 'approved') {
      for (const date of approvedSeasonDates(source.decisions) ?? []) {
        if (!available.has(date) || !request.dates.includes(date)) continue;
        const names = byDate.get(date) ?? new Set<string>();
        names.add(market.name);
        byDate.set(date, names);
      }
    }
    // Limit suggestions independently so even older approvals count for the schedule.
    if (seen.has(market.id) || reusable.length >= 8 || !request.agreed || !request.signature?.trim()) continue;
    seen.add(market.id);
    reusable.push({
      market: market.name,
      products: request.products,
      type: offer.types.some((t) => t.name === request.type) ? request.type : '',
      stall: offer.stalls.includes(request.stall) ? request.stall : '',
      answers: starterAnswers(questions, [submission], true),
    });
  }
  const conflicts = offer.dates.flatMap((date) => {
    const names = byDate.get(date);
    return names ? [{ date, markets: [...names].sort() }] : [];
  });
  return { reusable, conflicts };
}

/** Preview exactly what the vendor can copy. Empty fields intentionally
 * cleared during this session count as edits. A saved draft always wins. */
export function reusableFields(
  source: ReusableApplication,
  request: SeasonRequest,
  answers: Answers,
  edited: ReadonlySet<string>,
  hasDraft: boolean,
) {
  if (hasDraft) return null;
  const changes: Partial<Pick<SeasonRequest, 'type' | 'stall' | 'products'>> = {};
  if (!request.products.length && source.products.length && !edited.has('request.products')) changes.products = source.products;
  if (!request.type && source.type && !edited.has('request.type')) changes.type = source.type;
  if (!request.stall && source.stall && !edited.has('request.stall')) changes.stall = source.stall;
  const additions = Object.fromEntries(Object.entries(source.answers).filter(([id]) => !edited.has(id) && !Object.hasOwn(answers, id)));
  return Object.keys(changes).length || Object.keys(additions).length ? { changes, answers: additions } : null;
}

export function selectedConflicts(conflicts: readonly DateConflict[], dates: readonly string[]) {
  const selected = new Set(dates);
  return conflicts.filter(({ date }) => selected.has(date));
}
