/**
 * What a saved stall layout must look like, and the two functions that
 * check one. Split from `stallRules.ts` because these need zod and the
 * public market page, which reads layouts but never saves them, does not.
 */
import { z } from 'zod';
import {
  DEFAULT_STALL_FEET,
  EMPTY_LAYOUT,
  MAX_ROWS,
  MAX_STALLS,
  MAX_STALLS_PER_ROW,
  STALL_FEATURES,
  type StallLayout,
} from './stallRules.ts';

const ID = z.string().regex(/^[a-z0-9]{4,16}$/);

const line = (max: number) =>
  z
    .string()
    .transform((value) => value.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(max));

const feet = z.number().min(3).max(100);

const stallSchema = z.object({
  id: ID,
  label: line(12).pipe(z.string().min(1, 'Every stall needs a label')),
  width: feet.default(DEFAULT_STALL_FEET),
  depth: feet.default(DEFAULT_STALL_FEET),
  features: z
    .array(z.enum(STALL_FEATURES))
    .max(STALL_FEATURES.length)
    .default([])
    .transform((list) => STALL_FEATURES.filter((feature) => list.includes(feature))),
  note: line(120)
    .optional()
    .transform((value) => value || undefined),
});

const rowSchema = z.object({
  id: ID,
  name: line(24).pipe(z.string().min(1, 'Every row needs a name')),
  stalls: z.array(stallSchema).min(1, 'A row needs at least one stall').max(MAX_STALLS_PER_ROW),
  map: z
    .object({
      lat: z.number().min(-90).max(90),
      lon: z.number().min(-180).max(180),
      bearing: z.number().min(0).max(360),
    })
    .optional(),
});

export const stallLayoutSchema = z
  .object({ rows: z.array(rowSchema).max(MAX_ROWS, `A layout can have up to ${MAX_ROWS} rows`) })
  .superRefine((layout, ctx) => {
    const stalls = layout.rows.flatMap((row) => row.stalls);
    if (stalls.length > MAX_STALLS) ctx.addIssue({ code: 'custom', message: `A layout can have up to ${MAX_STALLS} stalls` });
    const ids = new Set<string>();
    for (const id of [...layout.rows.map((row) => row.id), ...stalls.map((stall) => stall.id)]) {
      if (ids.has(id)) ctx.addIssue({ code: 'custom', message: 'Something went wrong with this layout. Reload the page and try again.' });
      ids.add(id);
    }
    const labels = new Set<string>();
    for (const stall of stalls) {
      const key = stall.label.toLowerCase();
      if (labels.has(key)) {
        ctx.addIssue({ code: 'custom', message: `Two stalls are labelled ${stall.label}. Give each stall its own label.` });
        return;
      }
      labels.add(key);
    }
  });

/** A stored layout, re-validated; an unreadable one reads as empty. */
export function readStallLayout(stored: unknown): StallLayout {
  const parsed = stallLayoutSchema.safeParse(stored);
  return parsed.success ? parsed.data : EMPTY_LAYOUT;
}

/** The first problem with a layout in plain words, or null when it can be saved. */
export function layoutProblem(layout: unknown): string | null {
  const parsed = stallLayoutSchema.safeParse(layout);
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? 'Check the layout and try again.');
}
