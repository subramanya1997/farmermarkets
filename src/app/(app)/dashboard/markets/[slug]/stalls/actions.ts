'use server';

/**
 * Server actions for an organizer's stalls: the layout, the stall plan and
 * the check-in list. Each one re-checks the session; src/lib/stalls.ts
 * checks that the account manages the market.
 */
import { revalidatePath } from 'next/cache';
import { getPublishedMarket, getSessionUser, type ActionResult } from '@/lib/organizer';
import { saveStallLayout, saveStallPlan, setCheckIns, type PlanScope } from '@/lib/stalls';

async function context(slug: string) {
  const user = await getSessionUser();
  if (!user?.emailVerified) return { error: { ok: false as const, error: 'Your session ended. Sign in again to continue.' } };
  const market = await getPublishedMarket(String(slug));
  if (!market) return { error: { ok: false as const, error: 'We could not find that market.' } };
  return { user, market };
}

export async function saveStallLayoutAction(slug: string, layout: unknown): Promise<ActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  const result = await saveStallLayout(found.user, found.market, layout);
  if (result.ok) revalidatePath(`/dashboard/markets/${found.market.slug}/stalls`);
  return result;
}

/** `scope` is `{ weekday }` for the plan that repeats, `{ day }` for one calendar day. */
export async function saveStallPlanAction(slug: string, scope: PlanScope, plan: unknown): Promise<ActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  return saveStallPlan(found.user, found.market, scope, plan);
}

/** One tap on the check-in list, or "everyone else is here" for several vendors at once. */
export async function setCheckInsAction(
  slug: string,
  day: string,
  entries: { vendorId: string; value: 'present' | 'absent' | null; stallLabel?: string }[],
): Promise<ActionResult> {
  const found = await context(slug);
  if ('error' in found) return found.error!;
  return setCheckIns(found.user, found.market, String(day), Array.isArray(entries) ? entries.slice(0, 500) : []);
}
