import 'server-only';
import { and, between, eq, inArray, isNotNull, or } from 'drizzle-orm';
import { dbSchema, getDb } from '@/db';
import { addDays, usToday } from '@/lib/offeringDays';
import { countMarketDay, type DayTotals } from '@/lib/dashboardDay';
import { readDays } from '@/lib/vendorProfile';
import { inCurrentSeason } from '@/lib/seasonsSql';
import { approvedSeasonDates } from '@/lib/seasonOffer';
import { activeAssignments, allowedOn, resolveDay } from '@/lib/stallRules';
import type { OrganizerHomeMarket } from './overview';

const { vendorApplications: applications, marketAttendance: attendance, stallAssignments: stalls } = dbSchema;

/** One week of counts for the team. Only aggregate numbers go to the browser. */
export async function marketDaysFor(summaries: OrganizerHomeMarket[]) {
  const ids = summaries.filter((s) => !s.awaitingClaim && s.role).map((s) => s.market.id);
  const result = new Map<string, Record<string, DayTotals>>();
  if (!ids.length) return result;
  const { from, to } = usToday();
  const end = addDays(to, 6);
  const db = getDb();
  const [roster, plans, records] = await Promise.all([
    db.select({ marketId: applications.marketId, id: applications.vendorId, days: applications.days, decisions: applications.decisions })
      .from(applications)
      .where(and(inArray(applications.marketId, ids), eq(applications.status, 'approved'), inCurrentSeason())),
    db.select({ marketId: stalls.marketId, vendorId: stalls.vendorId, stallId: stalls.stallId, weekday: stalls.weekday, day: stalls.day })
      .from(stalls)
      .where(and(inArray(stalls.marketId, ids), or(isNotNull(stalls.weekday), between(stalls.day, from, end)))),
    db.select({ marketId: attendance.marketId, vendorId: attendance.vendorId, day: attendance.day, vendorStatus: attendance.vendorStatus, checkIn: attendance.checkIn })
      .from(attendance)
      .where(and(inArray(attendance.marketId, ids), between(attendance.day, from, end))),
  ]);
  for (const id of ids) {
    const vendors = roster.filter(r => r.marketId === id).map(r => ({
      id: r.id,
      days: r.decisions ? [] : readDays(r.days),
      approvedDates: approvedSeasonDates(r.decisions),
    }));
    if (!vendors.length) continue;
    const assignments = activeAssignments(plans.filter(r => r.marketId === id), vendors);
    const log = records.filter((r) => r.marketId === id);
    const days: Record<string, DayTotals> = {};
    for (let day = from; day <= end; day = addDays(day, 1)) {
      const assigned = new Set(Object.values(resolveDay(assignments, day).plan));
      days[day] = countMarketDay(day, vendors.filter(v => allowedOn(v, day)), assigned, log.filter((r) => r.day === day));
    }
    result.set(id, days);
  }
  return result;
}
