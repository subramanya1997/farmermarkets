import type { SeasonOffer, SeasonRequest } from '../../lib/seasonOffer.ts';
import { STARTER_QUESTIONS, type SeasonQuestion } from '../../lib/seasonRules.ts';

/** Some copied seasons still ask for products and space twice. Match only
 * unmodified starter questions. Leave ambiguous space descriptions alone. */
export function starterPrefills(questions: SeasonQuestion[], request: SeasonRequest) {
  const result: Record<string, string> = {};
  const { products, quantity, stall } = request;
  for (const question of questions) {
    if (question.id !== 'starter-products' && question.id !== 'starter-space') continue;
    const starter = STARTER_QUESTIONS.find(({ id }) => id === question.id);
    if (!starter || starter.label !== question.label || starter.type !== question.type || (starter.help ?? '') !== (question.help ?? ''))
      continue;
    if (question.id === 'starter-products') {
      const answer = products
        .map((name) => name.trim())
        .filter(Boolean)
        .join(', ');
      if (answer && answer.length <= 1500) result[question.id] = answer;
    } else {
      const truck = /\b(truck|trailer)\b/i.test(stall);
      const standard = /\b10\s*(?:×|x|by)\s*10\b/i.test(stall);
      const answer =
        quantity === 1 && truck
          ? 'A truck or trailer spot'
          : quantity === 1 && standard
            ? 'One 10 by 10 stall'
            : quantity === 2 && (standard || /\bstall\b/i.test(stall)) && !truck
              ? 'Two stalls'
              : '';
      if (answer && question.options?.includes(answer)) result[question.id] = answer;
    }
  }
  return result;
}

export function eligibleDates(offer: SeasonOffer, name: string, today: string) {
  const type = offer.types.find((item) => item.name === name);
  if (!type) return [];
  const full = new Set(type.soldOut);
  return offer.dates.filter((date) => date >= today && !full.has(date));
}

export interface RequestSuggestions {
  lead: string;
  phone: string;
  previous: SeasonRequest | null;
}

export function initialRequest(
  offer: SeasonOffer,
  revision: number,
  today: string,
  saved?: SeasonRequest,
  suggestions?: RequestSuggestions,
): SeasonRequest {
  const choose = (options: string[], previous?: string) =>
    previous && options.includes(previous) ? previous : options.length === 1 ? options[0] : '';
  const type = choose(
    offer.types.map((item) => item.name),
    saved?.type ?? suggestions?.previous?.type,
  );
  return {
    revision,
    type,
    dates: eligibleDates(offer, type, today).filter((date) => saved?.dates.includes(date)),
    products: saved?.products ?? suggestions?.previous?.products ?? [],
    lead: saved?.lead ?? suggestions?.lead ?? '',
    phone: saved?.phone ?? suggestions?.phone ?? '',
    stall: choose(offer.stalls, saved?.stall ?? suggestions?.previous?.stall),
    quantity: saved?.quantity ?? 1,
    preference: saved?.preference ?? '',
    plan: choose(
      offer.plans.map((item) => item.name),
      saved?.plan,
    ),
    // Opening a saved draft always requires a fresh signature.
    agreed: false,
    signature: '',
  };
}

export function updateRequest(offer: SeasonOffer, current: SeasonRequest, changes: Partial<SeasonRequest>, today: string) {
  const next = { ...current, ...changes };
  if (next.type !== current.type) {
    next.dates = eligibleDates(offer, next.type, today).filter((date) => current.dates.includes(date));
  }
  if (Object.keys(changes).some((key) => key !== 'agreed' && key !== 'signature')) {
    next.agreed = false;
    next.signature = '';
  }
  return next;
}
