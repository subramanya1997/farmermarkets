/**
 * The rules of market seasons as small pure functions and schemas: what a
 * season is, the questions an organizer may ask, how answers are checked and
 * reused, which product categories a market takes and when one is full, and
 * how next season is derived from this one.
 *
 * Pure module (no database, no server-only imports) so the forms, the server
 * actions and node tests all share it.
 */
import { z } from 'zod';
import { PRODUCT_CODES, line } from './listingEdits.ts';

export type ProductCode = (typeof PRODUCT_CODES)[number];
export type SeasonStatus = 'upcoming' | 'current' | 'past';

/* ------------------------------------------------------------------ *
 * Questions
 * ------------------------------------------------------------------ */

export const QUESTION_TYPES = ['short', 'long', 'single', 'multi', 'yesno', 'number'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  short: 'Short answer',
  long: 'Long answer',
  single: 'Pick one',
  multi: 'Pick any',
  yesno: 'Yes or no',
  number: 'Number',
};

export const MAX_QUESTIONS = 25;
export const MAX_OPTIONS = 12;
const MAX_SHORT = 200;
const MAX_LONG = 1500;

const optionSchema = z.string().trim().min(1, 'Write the choice').max(80);

export const seasonQuestionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,48}$/),
    type: z.enum(QUESTION_TYPES),
    label: z.string().trim().min(3, 'Write the question').max(160),
    help: line(240),
    required: z.boolean(),
    options: z.array(optionSchema).max(MAX_OPTIONS).optional(),
  })
  .superRefine((question, ctx) => {
    if (question.type !== 'single' && question.type !== 'multi') return;
    const options = question.options ?? [];
    if (options.length < 2) ctx.addIssue({ code: 'custom', path: ['options'], message: 'Add at least two choices' });
    if (new Set(options.map((option) => option.toLowerCase())).size !== options.length) {
      ctx.addIssue({ code: 'custom', path: ['options'], message: 'Two choices are the same' });
    }
  });

export type SeasonQuestion = z.infer<typeof seasonQuestionSchema>;

export const seasonQuestionsSchema = z
  .array(seasonQuestionSchema)
  .max(MAX_QUESTIONS, `A form can have up to ${MAX_QUESTIONS} questions`)
  .refine((questions) => new Set(questions.map((question) => question.id)).size === questions.length, { message: 'Two questions share an id' });

/**
 * The form an organizer gets without setting anything up. The ids are the
 * same at every market, so a vendor's answers carry from one market to the next.
 */
export const STARTER_QUESTIONS: SeasonQuestion[] = [
  { id: 'starter-products', type: 'long', label: 'What do you plan to sell at this market?', help: 'A short list is fine.', required: true },
  { id: 'starter-own-goods', type: 'yesno', label: 'Do you grow or make everything you sell?', required: true },
  { id: 'starter-sourcing', type: 'short', label: 'If not, where does the rest come from?', required: false },
  {
    id: 'starter-space',
    type: 'single',
    label: 'How much space do you need?',
    required: true,
    options: ['One 10 by 10 stall', 'Two stalls', 'A truck or trailer spot', 'Not sure yet'],
  },
  { id: 'starter-power', type: 'yesno', label: 'Do you need electricity?', required: false },
  { id: 'starter-other-markets', type: 'short', label: 'Which other markets do you sell at?', required: false },
];

/** Stored questions; null (never edited) or anything malformed falls back to the starter form. */
export function readQuestions(stored: unknown): SeasonQuestion[] {
  if (stored === null || stored === undefined) return STARTER_QUESTIONS;
  const parsed = seasonQuestionsSchema.safeParse(stored);
  return parsed.success ? parsed.data : STARTER_QUESTIONS;
}

/** A fresh id for a custom question, unique within the form. */
export function questionId(label: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  const base =
    label
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36) || 'question';
  // `starter-` ids are reserved for the shared starter questions.
  const safe = base.startsWith('starter-') ? `q-${base}`.slice(0, 40) : base;
  if (!used.has(safe)) return safe;
  for (let n = 2; n < 1000; n += 1) {
    if (!used.has(`${safe}-${n}`)) return `${safe}-${n}`;
  }
  return `${safe}-${Date.now().toString(36)}`;
}

/* ------------------------------------------------------------------ *
 * Answers
 * ------------------------------------------------------------------ */

export type AnswerValue = string | string[] | number | boolean;
export type Answers = Record<string, AnswerValue>;

function blank(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (Array.isArray(value) && value.length === 0);
}

/** One answer made to fit its question, or undefined when it does not. */
export function cleanAnswer(question: SeasonQuestion, value: unknown): AnswerValue | undefined {
  if (blank(value)) return undefined;
  switch (question.type) {
    case 'short':
    case 'long': {
      if (typeof value !== 'string') return undefined;
      const max = question.type === 'short' ? MAX_SHORT : MAX_LONG;
      const text = (question.type === 'short' ? value.replace(/\s+/g, ' ') : value.replace(/\r\n?/g, '\n')).trim().slice(0, max);
      return text || undefined;
    }
    case 'single':
      return typeof value === 'string' && question.options?.includes(value) ? value : undefined;
    case 'multi': {
      if (!Array.isArray(value)) return undefined;
      const picked = (question.options ?? []).filter((option) => value.includes(option));
      return picked.length ? picked : undefined;
    }
    case 'yesno':
      return typeof value === 'boolean' ? value : undefined;
    case 'number': {
      const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
      return Number.isFinite(number) && Math.abs(number) <= 1_000_000_000 ? number : undefined;
    }
  }
}

/**
 * Answers checked against a form: unknown ids are dropped, each value is made
 * to fit its question, and a required question left empty is an issue.
 */
export function checkAnswers(
  questions: readonly SeasonQuestion[],
  input: unknown,
): { answers: Answers; issues: { path: string; message: string }[] } {
  const source = input && typeof input === 'object' && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const answers: Answers = {};
  const issues: { path: string; message: string }[] = [];
  for (const question of questions) {
    const raw = source[question.id];
    const value = cleanAnswer(question, raw);
    if (value !== undefined) answers[question.id] = value;
    else if (!blank(raw) && question.type === 'number') issues.push({ path: `answers.${question.id}`, message: 'Enter a number' });
    else if (question.required) issues.push({ path: `answers.${question.id}`, message: 'Answer this one' });
  }
  return { answers, issues };
}

/** Stored answers re-read against today's form, never trusted as they are. */
export function readAnswers(questions: readonly SeasonQuestion[], stored: unknown): Answers {
  return checkAnswers(questions, stored).answers;
}

/** An answer as plain text for the desk, the admin page and exports. */
export function answerText(value: AnswerValue | undefined): string {
  if (value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (Array.isArray(value)) return value.join(', ');
  return String(value);
}

function sameQuestion(a: SeasonQuestion, b: SeasonQuestion): boolean {
  if (a.type !== b.type) return false;
  if (a.id.startsWith('starter-') || b.id.startsWith('starter-')) return a.id === b.id;
  const tidy = (label: string) => label.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return tidy(a.label) === tidy(b.label);
}

/**
 * Answers a vendor already gave elsewhere, offered for this form: the same
 * starter question, or a question with the same wording and type. `earlier`
 * is newest first; the first fit wins. Choices the new form lacks are dropped.
 */
export function suggestAnswers(
  questions: readonly SeasonQuestion[],
  earlier: readonly { questions: readonly SeasonQuestion[]; answers: unknown }[],
): Answers {
  const suggested: Answers = {};
  for (const question of questions) {
    for (const past of earlier) {
      const source = past.answers && typeof past.answers === 'object' ? (past.answers as Record<string, unknown>) : {};
      const match = past.questions.find((candidate) => sameQuestion(question, candidate) && !blank(source[candidate.id]));
      if (!match) continue;
      const value = cleanAnswer(question, source[match.id]);
      if (value === undefined) continue;
      suggested[question.id] = value;
      break;
    }
  }
  return suggested;
}

/* ------------------------------------------------------------------ *
 * Product categories and caps
 * ------------------------------------------------------------------ */

export const MAX_CAP = 500;

export const seasonCategoriesSchema = z.object({
  /** False: every category is welcome. True: only the ones in `allowed`. */
  limited: z.boolean().default(false),
  allowed: z.array(z.enum(PRODUCT_CODES)).max(PRODUCT_CODES.length).default([]),
  /** Most approved vendors per category; a category without an entry has no cap. */
  caps: z.partialRecord(z.enum(PRODUCT_CODES), z.number().int().min(1).max(MAX_CAP)).default({}),
});

export type SeasonCategories = z.infer<typeof seasonCategoriesSchema>;

export const OPEN_CATEGORIES: SeasonCategories = { limited: false, allowed: [], caps: {} };

export function readCategories(stored: unknown): SeasonCategories {
  const parsed = seasonCategoriesSchema.safeParse(stored ?? {});
  if (!parsed.success) return OPEN_CATEGORIES;
  const allowed = PRODUCT_CODES.filter((code) => parsed.data.allowed.includes(code));
  // "Only these" with nothing picked would shut every vendor out: read it as open.
  return parsed.data.limited && allowed.length === 0 ? { ...parsed.data, limited: false, allowed: [] } : { ...parsed.data, allowed };
}

/** The categories a vendor may apply under, in the usual order. */
export function acceptedCategories(categories: SeasonCategories): ProductCode[] {
  return categories.limited ? PRODUCT_CODES.filter((code) => categories.allowed.includes(code)) : [...PRODUCT_CODES];
}

export interface CategoryStanding {
  code: ProductCode;
  approved: number;
  cap: number | null;
  full: boolean;
}

/** How each accepted category stands against its cap. */
export function categoryStandings(categories: SeasonCategories, approvedByCategory: Readonly<Record<string, number>>): CategoryStanding[] {
  return acceptedCategories(categories).map((code) => {
    const cap = categories.caps[code] ?? null;
    const approved = approvedByCategory[code] ?? 0;
    return { code, approved, cap, full: cap !== null && approved >= cap };
  });
}

/** The category an application lands in when the vendor did not pick: the first thing they sell that the market takes. */
export function defaultCategory(categories: SeasonCategories, products: readonly string[]): ProductCode | null {
  const accepted = acceptedCategories(categories);
  return accepted.find((code) => products.includes(code)) ?? null;
}

/* ------------------------------------------------------------------ *
 * Seasons
 * ------------------------------------------------------------------ */

const day = z
  .union([z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-05-01'), z.literal('')])
  .transform((value) => value || null)
  .nullable()
  .optional()
  .transform((value) => value ?? null);

export const seasonDetailsSchema = z
  .object({
    name: z.string().trim().min(2, 'Name the season').max(60),
    starts_on: day,
    ends_on: day,
    applications_open_on: day,
    applications_close_on: day,
  })
  .superRefine((season, ctx) => {
    if (season.starts_on && season.ends_on && season.ends_on < season.starts_on) {
      ctx.addIssue({ code: 'custom', path: ['ends_on'], message: 'The last day is before the first day' });
    }
    if (season.applications_open_on && season.applications_close_on && season.applications_close_on < season.applications_open_on) {
      ctx.addIssue({ code: 'custom', path: ['applications_close_on'], message: 'Applications close before they open' });
    }
  });

export type SeasonDetails = z.infer<typeof seasonDetailsSchema>;

export interface SeasonWindow {
  applicationsOpenOn: string | null;
  applicationsCloseOn: string | null;
}

export type WindowState = 'open' | 'not_yet' | 'closed';

/** Where `today` (YYYY-MM-DD) falls in a season's application window. Both ends are inclusive. */
export function applicationWindow(season: SeasonWindow, today: string): WindowState {
  if (season.applicationsOpenOn && today < season.applicationsOpenOn) return 'not_yet';
  if (season.applicationsCloseOn && today > season.applicationsCloseOn) return 'closed';
  return 'open';
}

/** "2026 season" for a market that has not named one. */
export function defaultSeasonName(today: string): string {
  return `${today.slice(0, 4)} season`;
}

/** "2026 season" gives "2027 season"; a name with no year gets next year's put in front. */
export function nextSeasonName(name: string, today: string): string {
  const bumped = name.replace(/\b(20\d{2})\b/g, (year) => String(Number(year) + 1));
  if (bumped !== name) return bumped;
  return `${Number(today.slice(0, 4)) + 1} ${name}`.slice(0, 60);
}

/** The same day one year on; Feb 29 lands on Feb 28. */
export function plusOneYear(isoDay: string | null): string | null {
  if (!isoDay) return null;
  const [year, month, dayOfMonth] = isoDay.split('-').map(Number);
  const leapDay = month === 2 && dayOfMonth === 29;
  return `${year + 1}-${String(month).padStart(2, '0')}-${String(leapDay ? 28 : dayOfMonth).padStart(2, '0')}`;
}

/* ------------------------------------------------------------------ *
 * The wait-list
 * ------------------------------------------------------------------ */

/** Wait-listed applications in the order they will be offered a spot, with a 1-based place. */
export function waitlistOrder<T extends { waitlistPosition: number | null; decidedAt: Date | null; createdAt: Date }>(rows: readonly T[]): (T & { place: number })[] {
  return [...rows]
    .sort(
      (a, b) =>
        (a.waitlistPosition ?? Number.MAX_SAFE_INTEGER) - (b.waitlistPosition ?? Number.MAX_SAFE_INTEGER) ||
        (a.decidedAt ?? a.createdAt).getTime() - (b.decidedAt ?? b.createdAt).getTime(),
    )
    .map((row, index) => ({ ...row, place: index + 1 }));
}
