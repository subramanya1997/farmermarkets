/**
 * Turning a pasted spreadsheet or a CSV file into a vendor roster.
 *
 * Pure module: the import screen runs it in the browser to show the confirm
 * step, and the server runs `rosterRowsSchema` again on what comes back, so
 * nothing here is trusted just because the browser did it first.
 *
 * The steps: `parseTable` (text to cells), `guessMapping` (which column is
 * the email, the name, the products), `buildRoster` (cells to clean rows,
 * with a reason for every row left out).
 */
import { z } from 'zod';
import { PRODUCT_CODES } from './listingEdits.ts';

export type ProductCode = (typeof PRODUCT_CODES)[number];

/** Rows one import may hold. A bigger roster goes in as several pastes. */
export const MAX_ROSTER_ROWS = 150;
/** Pasted text or file size, in characters. */
export const MAX_ROSTER_CHARS = 200_000;
export const MAX_ROSTER_COLUMNS = 30;
/** Extra columns kept with each vendor ("Phone", "Stall"). */
export const MAX_ROSTER_DETAILS = 6;

export const ROSTER_FIELDS = ['email', 'name', 'products', 'keep', 'skip'] as const;
export type RosterField = (typeof ROSTER_FIELDS)[number];

export const ROSTER_FIELD_LABELS: Record<RosterField, string> = {
  email: 'Email',
  name: 'Business name',
  products: 'What they sell',
  keep: 'Keep as a note',
  skip: 'Leave out',
};

export interface RosterTable {
  headers: string[];
  rows: string[][];
  /** False when the first line already looked like a vendor, so we named the columns ourselves. */
  hadHeader: boolean;
}

const EMAIL = /^[^\s@<>(),;]+@[^\s@<>(),;]+\.[^\s@<>(),;]{2,}$/;

export function looksLikeEmail(value: string): boolean {
  return value.length <= 254 && EMAIL.test(value);
}

/** "Pat Lee <pat@farm.org>" and "mailto:pat@farm.org" both give the bare address. */
export function cleanEmail(value: string): string {
  const text = value.trim().replace(/^mailto:/i, '');
  const angled = text.match(/<([^<>]+)>/);
  return (angled ? angled[1] : text).trim().replace(/[.,;]+$/, '').toLowerCase();
}

function cleanCell(value: string): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
}

/** Tabs when a spreadsheet was pasted, otherwise whichever of comma and semicolon the first line uses more. */
function delimiterOf(text: string): string {
  const first = text.split('\n', 1)[0] ?? '';
  if (first.includes('\t')) return '\t';
  return (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
}

/** Splits delimited text into cells, honouring double quotes ("Smith, Jones" stays one cell). */
function cells(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        cell += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"' && cell.trim() === '') quoted = true;
    else if (char === delimiter) {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  row.push(cell);
  rows.push(row);
  return rows;
}

export function parseTable(input: string): RosterTable {
  const text = input.slice(0, MAX_ROSTER_CHARS).replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const raw = cells(text, delimiterOf(text))
    .map((row) => row.slice(0, MAX_ROSTER_COLUMNS).map(cleanCell))
    .filter((row) => row.some(Boolean));
  if (raw.length === 0) return { headers: [], rows: [], hadHeader: false };
  const width = raw.reduce((max, row) => Math.max(max, row.length), 0);
  const padded = raw.map((row) => [...row, ...Array<string>(width - row.length).fill('')]);
  // An invalid or missing address on the first vendor must still appear in review.
  const heading = /^(?:(?:vendor|business|farm|company|contact|owner|primary|work|alternate|preferred)\s+)?(?:e[ -]?mail(?:\s+address)?|name|products?|phone|category|contact|what (?:they|you) sell)$/i;
  const hadHeader = padded.length > 1 && padded[0].some((cell) => heading.test(cell)) && !padded[0].some((cell) => cell.includes('@'));
  const headers = hadHeader ? padded[0].map((cell, index) => cell || `Column ${index + 1}`) : padded[0].map((_, index) => `Column ${index + 1}`);
  return { headers, rows: hadHeader ? padded.slice(1) : padded, hadHeader };
}

const NAME_HINTS = [/business|farm|company|vendor|booth|organi[sz]ation|dba/i, /^name$|\bname\b/i];
const PERSON_HINT = /first|last|contact|owner|person/i;
const PRODUCT_HINT = /product|sell|item|goods|categor|offering|what/i;
const EMAIL_HINT = /e-?mail/i;

/** Which column is what. Exactly one email column, at most one name and one products column. */
export function guessMapping(table: RosterTable): RosterField[] {
  const { headers, rows } = table;
  const filled = (index: number) => rows.filter((row) => row[index]).length;
  const emailShare = (index: number) => {
    const total = filled(index);
    return total === 0 ? 0 : rows.filter((row) => looksLikeEmail(cleanEmail(row[index] ?? ''))).length / total;
  };
  const columns = headers.map((_, index) => index);

  // The column that holds email addresses wins over one that is merely called "email".
  const email = [...columns].sort((a, b) => emailShare(b) - emailShare(a) || Number(EMAIL_HINT.test(headers[b])) - Number(EMAIL_HINT.test(headers[a])))[0];
  const emailColumn = email !== undefined && (emailShare(email) >= 0.5 || EMAIL_HINT.test(headers[email])) ? email : -1;

  const free = (index: number) => index !== emailColumn && filled(index) > 0;
  const name =
    columns.find((index) => free(index) && NAME_HINTS[0].test(headers[index])) ??
    columns.find((index) => free(index) && NAME_HINTS[1].test(headers[index]) && !PERSON_HINT.test(headers[index])) ??
    // No header to go by: the first other column of a headerless paste is almost always the name.
    (table.hadHeader ? undefined : columns.find(free)) ??
    -1;
  const products = columns.find((index) => free(index) && index !== name && PRODUCT_HINT.test(headers[index])) ?? -1;

  let kept = 0;
  return columns.map((index) => {
    if (index === emailColumn) return 'email';
    if (index === name) return 'name';
    if (index === products) return 'products';
    if (filled(index) === 0 || !table.hadHeader) return 'skip';
    kept += 1;
    return kept <= MAX_ROSTER_DETAILS ? 'keep' : 'skip';
  });
}

/** Words in a roster's "products" cell, mapped onto the site's broad product groups. */
const PRODUCT_WORDS: [ProductCode, RegExp][] = [
  ['fresh_produce', /produce|vegetable|veg\b|veggies|fruit|greens|tomato|berr|apple|peach|mushroom|microgreen|lettuce|corn|melon|squash|pepper|potato|citrus|orchard/i],
  ['meat', /meat|beef|pork|lamb|chicken|poultry|sausage|bacon|jerky|bison|turkey|seafood|fish|salmon/i],
  ['dairy', /dairy|cheese|milk|yogurt|butter|cream|kefir/i],
  ['eggs', /\beggs?\b/i],
  ['herbs', /herb|basil|spice|tea\b|teas\b|seasoning/i],
  ['crafts', /craft|soap|candle|jewel|pottery|ceramic|wood|art\b|artisan|knit|textile|leather|skincare|skin care|handmade/i],
  ['prepared_food', /prepared|food truck|tamale|taco|empanada|bbq|barbecue|sandwich|pizza|dumpling|hot food|meals?\b|coffee|juice|lemonade|kombucha|salsa|hummus|pasta|tortilla|popcorn/i],
  ['baked_goods', /bak|bread|pastr|cookie|pie\b|pies\b|cake|donut|doughnut|bagel|granola|sourdough/i],
  ['flowers', /flower|floral|bouquet|plant|nursery|succulent|seedling/i],
  ['honey', /honey|bee\b|bees\b|apiar/i],
  ['preserves', /jam|jelly|preserve|pickle|sauce|syrup|ferment|canned|relish|chutney/i],
  ['wine', /wine|cider|beer|mead|spirits|distill|brew/i],
  ['oils_vinegars', /olive oil|vinegar|balsamic|\boil\b|evoo/i],
];

export function guessProducts(text: string): ProductCode[] {
  return PRODUCT_WORDS.filter(([, words]) => words.test(text)).map(([code]) => code);
}

export interface RosterRow {
  email: string;
  name: string;
  products: ProductCode[];
  details: Record<string, string>;
}

export interface RosterProblem {
  /** 1-based row in what was pasted, header not counted. */
  row: number;
  reason: string;
  value: string;
}

export interface RosterBuild {
  rows: RosterRow[];
  problems: RosterProblem[];
  /** Rows beyond `MAX_ROSTER_ROWS`, left for the next import. */
  overflow: number;
}

export function buildRoster(table: RosterTable, mapping: readonly RosterField[]): RosterBuild {
  const emailColumn = mapping.indexOf('email');
  const nameColumn = mapping.indexOf('name');
  const productsColumn = mapping.indexOf('products');
  const rows: RosterRow[] = [];
  const problems: RosterProblem[] = [];
  const seen = new Set<string>();
  let overflow = 0;
  table.rows.forEach((cellsOfRow, index) => {
    const row = index + 1;
    const rawEmail = emailColumn >= 0 ? (cellsOfRow[emailColumn] ?? '') : '';
    const name = (nameColumn >= 0 ? (cellsOfRow[nameColumn] ?? '') : '').slice(0, 120);
    if (!rawEmail) {
      problems.push({ row, reason: 'No email address', value: name });
      return;
    }
    // "a@x.org; b@x.org" in one cell: the first address is the one we write to.
    const email = cleanEmail(rawEmail.split(/[;,\s]+(?=[^\s@]+@)/)[0] ?? '');
    if (!looksLikeEmail(email)) {
      problems.push({ row, reason: 'Email address does not look right', value: rawEmail });
      return;
    }
    if (seen.has(email)) {
      problems.push({ row, reason: 'Same email as a row above', value: email });
      return;
    }
    seen.add(email);
    if (rows.length >= MAX_ROSTER_ROWS) {
      overflow += 1;
      return;
    }
    const productsText = productsColumn >= 0 ? (cellsOfRow[productsColumn] ?? '') : '';
    const details: Record<string, string> = {};
    if (productsText) details['What they sell'] = productsText.slice(0, 200);
    mapping.forEach((field, column) => {
      const value = cellsOfRow[column];
      if (field === 'keep' && value && Object.keys(details).length < MAX_ROSTER_DETAILS + 1) {
        details[(table.headers[column] ?? `Column ${column + 1}`).slice(0, 40)] = value.slice(0, 200);
      }
    });
    rows.push({ email, name, products: guessProducts(`${productsText} ${name}`), details });
  });
  return { rows, problems, overflow };
}

/** What the server accepts from the confirm step. */
export const rosterRowsSchema = z
  .array(
    z
      .object({
        email: z
          .string()
          .trim()
          .toLowerCase()
          .max(254)
          .refine((value) => looksLikeEmail(value), 'Email address does not look right'),
        name: z
          .string()
          .max(120)
          .transform((value) => cleanCell(value)),
        products: z.array(z.enum(PRODUCT_CODES)).max(PRODUCT_CODES.length),
        details: z.record(z.string().max(40), z.string().max(200)).refine((value) => Object.keys(value).length <= MAX_ROSTER_DETAILS + 1, 'Too many notes'),
      })
      .strict(),
  )
  .min(1, 'Add at least one vendor')
  .max(MAX_ROSTER_ROWS, `Import up to ${MAX_ROSTER_ROWS} vendors at a time`);
