import type { ListingEdits } from './listingEdits.ts';

export type MarketQuestion = 'address' | 'hours' | 'website' | 'description';

interface SourceListing {
  address?: string;
  organization_description?: string;
  websites?: string[];
  days?: string[];
  season?: string;
  first_party?: { operations?: { schedules?: readonly unknown[] } };
}

/** The editor may omit a source value it cannot represent, such as nonweekly hours. */
export function marketQuestions(edits: ListingEdits, source: SourceListing): MarketQuestion[] {
  const questions: MarketQuestion[] = [];
  if (!edits.location?.address?.trim() && !source.address?.trim() && !edits.location?.suppress_map) {
    questions.push('address');
  }
  const hasHours = edits.schedules?.length || source.first_party?.operations?.schedules?.length ||
    source.days?.some((day) => day.trim()) || /\d\s*(?::\d\d|[ap]\.?m)/i.test(source.season ?? '');
  if (!hasHours && (!edits.status || edits.status.value === 'active')) questions.push('hours');
  if (!edits.contact?.websites.length && !source.websites?.some((site) => site.trim())) questions.push('website');
  if (!edits.about?.description?.trim() && !source.organization_description?.trim()) questions.push('description');
  return questions;
}

export function websiteWithProtocol(input: string) {
  const value = input.trim();
  return value && !/^[a-z][a-z0-9+.-]*:/i.test(value) ? 'https://' + value : value;
}
