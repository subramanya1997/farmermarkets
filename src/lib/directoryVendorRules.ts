/**
 * Pure rules for directory vendors: imported listings that have a public,
 * unclaimed page at /vendors/<slug> (src/lib/directoryVendors.ts).
 *
 * Shared by the import script (scripts/directory-vendors-import.mjs), the
 * vendor page and the sitemap, so "indexable" means the same thing in all
 * three. No database or server imports, so node tests can load it.
 */

export const DIRECTORY_PRODUCT_CODES = [
  'fresh_produce', 'meat', 'dairy', 'eggs', 'herbs', 'crafts', 'prepared_food',
  'baked_goods', 'flowers', 'honey', 'preserves', 'wine', 'oils_vinegars',
] as const;
export type DirectoryProductCode = (typeof DIRECTORY_PRODUCT_CODES)[number];

export type DirectorySocialPlatform = 'facebook' | 'instagram' | 'x' | 'other';

export interface DirectorySocialProfile {
  platform: DirectorySocialPlatform;
  url: string;
}

export interface DirectoryProduct {
  name: string;
  category?: string;
  organic?: boolean;
  /** Lowercase three letter months, e.g. ['jun', 'jul']. */
  months?: string[];
}

export interface DirectoryPhoto {
  url: string;
  pathname: string;
  width?: number;
  height?: number;
  alt: string;
}

export interface DirectoryFarm {
  isFarm?: boolean;
  certifiedOrganic?: boolean;
  organic?: boolean;
  acres?: number | null;
}

/** The fields the indexable rule looks at. */
export interface IndexableInput {
  website?: string | null;
  products: readonly DirectoryProduct[];
  description?: string | null;
  /** Photos the listing has, copied or still waiting to be copied. */
  photoCount: number;
  hidden?: boolean;
}

export const MIN_INDEXABLE_PRODUCTS = 3;
export const MIN_INDEXABLE_DESCRIPTION = 200;

/**
 * A listing search engines may index. It has to stand as a page in its own
 * right: the business's own website (a social profile alone does not count),
 * a real description, three or more products and at least one photo. Every
 * other listing still renders, with noindex, and stays out of the sitemap.
 *
 * The bar was "a website or social profile, and three products or a
 * description" until December 2026. That let 33,850 imported listings into
 * the sitemap, more than twice the market and city pages together, ten days
 * after Google's November 2026 core update demoted the whole site for
 * templated pages. This bar keeps about 5,900.
 *
 * The same rule in SQL is `scripts/directory-vendors-reindex.mjs`, which
 * recomputes the stored column; keep the two in step.
 */
export function isIndexable(v: IndexableInput): boolean {
  if (v.hidden) return false;
  return (
    Boolean(v.website) &&
    (v.description ?? '').trim().length >= MIN_INDEXABLE_DESCRIPTION &&
    v.products.length >= MIN_INDEXABLE_PRODUCTS &&
    v.photoCount > 0
  );
}

/* ---------------------------- text cleanup ---------------------------- */

/** Trims, folds odd spaces, turns en and em dashes into hyphens; empty becomes null. */
export function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value
    .replace(/[   ]/g, ' ')
    .replace(/[​-‍﻿]/g, '')
    .replace(/[–—]/g, '-')
    .replace(/[ \t]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text === '' ? null : text;
}

/** A full https URL, or null. Adds a missing scheme; rejects anything else. */
export function cleanUrl(value: unknown): string | null {
  const text = cleanText(value);
  if (!text || /\s/.test(text)) return null;
  const withScheme = /^https?:\/\//i.test(text) ? text : `https://${text.replace(/^\/+/, '')}`;
  try {
    const url = new URL(withScheme);
    if (!url.hostname.includes('.') || url.username || url.password) return null;
    url.protocol = 'https:';
    return url.toString();
  } catch {
    return null;
  }
}

/** A social profile URL from a handle or link, or null. */
export function socialUrl(platform: DirectorySocialPlatform, value: unknown): string | null {
  const text = cleanText(value);
  if (!text) return null;
  const handle = text.replace(/^@/, '');
  if (/^[A-Za-z0-9_.]{2,40}$/.test(handle) && !handle.includes('..')) {
    if (platform === 'instagram') return `https://www.instagram.com/${handle}`;
    if (platform === 'facebook') return `https://www.facebook.com/${handle}`;
    if (platform === 'x') return `https://x.com/${handle}`;
  }
  return cleanUrl(text);
}

const SOCIAL_HOSTS: [RegExp, DirectorySocialPlatform][] = [
  [/(^|\.)facebook\.com$|(^|\.)fb\.com$/i, 'facebook'],
  [/(^|\.)instagram\.com$/i, 'instagram'],
  [/(^|\.)(twitter|x)\.com$/i, 'x'],
];

/** The social platform a URL belongs to, or null for an ordinary website. */
export function socialPlatformOf(url: string): DirectorySocialPlatform | null {
  try {
    const host = new URL(url).hostname;
    return SOCIAL_HOSTS.find(([pattern]) => pattern.test(host))?.[1] ?? null;
  } catch {
    return null;
  }
}

/**
 * Many listings give a Facebook or Instagram page as their website. That
 * link joins the social profiles (unless the same platform is already there)
 * and the website stays empty, so a page never lists Facebook twice.
 */
export function splitWebsite(
  website: string | null,
  socials: readonly DirectorySocialProfile[],
): { website: string | null; socialProfiles: DirectorySocialProfile[] } {
  const platform = website ? socialPlatformOf(website) : null;
  if (!website || !platform) return { website, socialProfiles: [...socials] };
  const has = socials.some((s) => s.platform === platform);
  return { website: null, socialProfiles: has ? [...socials] : [{ platform, url: website }, ...socials] };
}

/** Placeholder product names the source uses that say nothing. */
export function isPlaceholderProduct(name: string): boolean {
  return /^(other|misc\.?|miscellaneous|n\/?a|none|various)$/i.test(name.trim());
}

/* ------------------------------ places ------------------------------ */

/** "PORTLAND" and "portland" become "Portland"; names with mixed case are kept. */
export function cleanPlaceName(value: unknown): string | null {
  const text = cleanText(value);
  if (!text) return null;
  if (text !== text.toUpperCase() && text !== text.toLowerCase()) return text;
  return text.toLowerCase().replace(/(^|[\s\-'.(])([a-z])/g, (_m, lead: string, ch: string) => lead + ch.toUpperCase());
}

const US_STATES = new Set(
  'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU'.split(' '),
);
const CA_PROVINCES = new Set('AB BC MB NB NL NS NT NU ON PE QC SK YT'.split(' '));

/** The country, inferred from the state code when the source value is missing or a number. */
export function normalizeCountry(country: unknown, state: unknown): string | null {
  const c = cleanText(country);
  const s = (cleanText(state) ?? '').toUpperCase();
  if (c && !/^\d+$/.test(c)) return c;
  if (US_STATES.has(s)) return 'United States';
  if (CA_PROVINCES.has(s)) return 'Canada';
  return null;
}

/** A two letter state or province code, or null for blanks and placeholders like "0". */
export function normalizeState(state: unknown): string | null {
  const s = (cleanText(state) ?? '').toUpperCase();
  return /^[A-Z]{2}$/.test(s) ? s : null;
}

/* ---------------------------- product codes ---------------------------- */

const CATEGORY_CODES: Record<string, DirectoryProductCode[]> = {
  'vegetables & herbs': ['fresh_produce'],
  fruit: ['fresh_produce'],
  berries: ['fresh_produce'],
  dairy: ['dairy'],
  'protein foods': ['meat'],
  'bakery items': ['baked_goods'],
  'ready to eat food & beverages (concession)': ['prepared_food'],
  'arts & crafts': ['crafts'],
  flowers: ['flowers'],
  'nursery stock': ['flowers'],
  'processed food & beverage': ['preserves'],
};

const NAME_CODES: [RegExp, DirectoryProductCode][] = [
  [/\beggs?\b/i, 'eggs'],
  [/\bhoney\b/i, 'honey'],
  [/\b(wine|cider|mead)\b/i, 'wine'],
  [/\b(basil|cilantro|dill|parsley|mint|thyme|rosemary|sage|oregano|herbs?)\b/i, 'herbs'],
  [/\b(jam|jelly|preserves|salsa|sauce|pickles?)\b/i, 'preserves'],
  [/\b(olive oil|vinegar|balsamic|extra virgin|evoo|oil)\b/i, 'oils_vinegars'],
];

/** Broad product codes from the source's categories and product names, in a stable order. */
export function productCodesFor(categories: readonly string[], productNames: readonly string[]): DirectoryProductCode[] {
  const codes = new Set<DirectoryProductCode>();
  for (const category of categories) for (const code of CATEGORY_CODES[category.trim().toLowerCase()] ?? []) codes.add(code);
  for (const name of productNames) for (const [pattern, code] of NAME_CODES) if (pattern.test(name)) codes.add(code);
  return DIRECTORY_PRODUCT_CODES.filter((code) => codes.has(code));
}

/* ------------------------------ seasons ------------------------------ */

export const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'] as const;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Short and scannable: "Jun to Sep", "All year" or "May, Jul, Oct"; null without months. */
export function seasonLabel(months: readonly string[] | undefined): string | null {
  const idx = [...new Set((months ?? []).map((m) => MONTHS.indexOf(m.toLowerCase() as (typeof MONTHS)[number])))]
    .filter((i) => i >= 0)
    .sort((a, b) => a - b);
  if (!idx.length) return null;
  if (idx.length === 12) return 'All year';
  const contiguous = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (contiguous && idx.length > 2) return `${MONTH_NAMES[idx[0]]} to ${MONTH_NAMES[idx[idx.length - 1]]}`;
  return idx.map((i) => MONTH_NAMES[i]).join(', ');
}

/** Months in which at least one product is available, for a season strip. */
export function availableMonths(products: readonly DirectoryProduct[]): Set<string> {
  const months = new Set<string>();
  for (const p of products) for (const m of p.months ?? []) months.add(m.toLowerCase());
  return months;
}

/* ------------------------------ wording ------------------------------ */

/** "Seattle, WA" from whatever parts exist. */
export function placeLabel(city?: string | null, state?: string | null): string {
  return [cleanText(city), cleanText(state)].filter(Boolean).join(', ');
}

/** A slug for a name and place, used only when the source gives none. */
export function slugify(...parts: (string | null | undefined)[]): string {
  return parts
    .filter(Boolean)
    .join(' ')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}
