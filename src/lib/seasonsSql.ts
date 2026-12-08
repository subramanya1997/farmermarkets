/**
 * SQL conditions on `vendor_applications` for "which season is this row in".
 * A vendor has one application per market per season, so anything that means
 * "vendors selling at the market now" needs `inCurrentSeason()` next to
 * `status = 'approved'`. A null `season_id` reads as the current season.
 */
import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import { dbSchema } from '@/db';

const { vendorApplications, marketSeasons } = dbSchema;

/** The application belongs to its market's current season. */
export function inCurrentSeason(): SQL {
  return sql`(${vendorApplications.seasonId} is null or exists (select 1 from ${marketSeasons} where ${marketSeasons.id} = ${vendorApplications.seasonId} and ${marketSeasons.status} = 'current'))`;
}

/** The application belongs to a season that has not ended (current or upcoming). */
export function inLiveSeason(): SQL {
  return sql`(${vendorApplications.seasonId} is null or exists (select 1 from ${marketSeasons} where ${marketSeasons.id} = ${vendorApplications.seasonId} and ${marketSeasons.status} <> 'past'))`;
}
