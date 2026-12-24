/** Offline checks for the organizer's actual review controls. */
import { expect, mock, test } from 'bun:test';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const save = mock(() => { throw new Error('Selection must not save a review'); });
mock.module('../src/app/(app)/dashboard/markets/[slug]/vendors/actions.ts', () => ({ reviewSeasonLinesAction: save }));
const { approvePending, GuardDecision, ReviewWorkspace, SeasonReview } =
  await import('../src/components/organizer/vendors/SeasonReview.tsx');

const draft = {
  dates: { '2027-04-04': 'pending', '2027-04-11': 'declined', '2027-04-18': 'approved' },
  products: { Chiles: 'pending', Basil: 'declined' },
  note: 'Bring chiles only.',
};

function render(changes, editable = true) {
  const saved = { ...changes, version: 1 };
  return renderToStaticMarkup(h(ReviewWorkspace, { saved },
    h(SeasonReview, {
      saved, editable, timezone: 'America/Los_Angeles', submittedAt: '2027-03-01T12:00:00Z',
      slug: 'market', applicationId: 'test',
      quote: { reviewCents: 0, membershipCents: 0, dailyCents: 2000, discountCents: 0, totalCents: 6000 },
    }),
    h(GuardDecision, null, h('button', null, 'Approve vendor')),
  ));
}

test('bulk selection changes pending choices only, keeps the draft note and never submits', () => {
  const before = structuredClone(draft);
  const selected = approvePending(draft);
  expect(selected).toEqual({
    dates: { ...draft.dates, '2027-04-04': 'approved' },
    products: { ...draft.products, Chiles: 'approved' },
    note: draft.note,
  });
  expect(draft).toEqual(before);
  expect(approvePending(draft, 'dates').products).toEqual(draft.products);
  expect(approvePending(draft, 'products').dates).toEqual(draft.dates);
  expect(approvePending(selected)).toEqual(selected);
  expect(save).not.toHaveBeenCalled();
});

test('available actions distinguish all requested items, remaining pending items and a read-only review', () => {
  const fresh = { dates: { '2027-04-04': 'pending' }, products: { Basil: 'pending' }, note: '' };
  expect(render(fresh)).toMatch(/<button [^>]*type="button"[^>]*>Approve all requested dates and products<\/button>/);
  const partial = render(draft);
  expect(partial).toContain('Approve all pending dates and products');
  expect(partial).toContain('Declined items stay declined.');
  expect(partial).toContain('2 pending');
  expect(render(draft, false)).not.toContain('Approve all');
  expect(render(approvePending(draft))).not.toContain('Approve all');
  expect(save).not.toHaveBeenCalled();
});

test('shadcn verdicts label every product and date and lock read-only decisions', () => {
  const markup = render(draft);
  const triggers = markup.match(/<button [^>]*data-slot="select-trigger"[^>]*>/g) ?? [];
  expect(triggers).toHaveLength(5);
  const ids = triggers.map(trigger => trigger.match(/ id="([^"]+)"/)?.[1]);
  expect(new Set(ids).size).toBe(5);
  for (const id of ids) expect(markup).toContain(`for="${id}"`);
  const locked = render(draft, false).match(/<button [^>]*data-slot="select-trigger"[^>]*>/g) ?? [];
  expect(locked).toHaveLength(5);
  expect(locked.every(trigger => trigger.includes('disabled='))).toBe(true);
});

test('row width selectors retain label associations, mixed rows and nonstandard dimensions', async () => {
  mock.module('next/navigation', () => ({ useRouter: () => ({ refresh() {} }) }));
  mock.module('../src/app/(app)/dashboard/markets/[slug]/stalls/actions.ts', () => ({ saveStallLayoutAction: save }));
  const { LayoutBuilder } = await import('../src/components/stalls/LayoutBuilder.tsx');
  const row = (id, widths) => ({
    id, name: id, stalls: widths.map((width, index) => ({
      id: id + index, label: id + index, width, depth: 10, features: [],
    })),
  });
  const markup = renderToStaticMarkup(h(LayoutBuilder, {
    slug: 'market', layout: { rows: [row('A', [5, 10]), row('B', [13, 13])] }, pin: null, assignedStallIds: [],
  }));
  expect(markup.match(/data-slot="select-trigger"/g)).toHaveLength(2);
  for (const id of ['row-width-A', 'row-width-B']) {
    expect(markup).toContain(`for="${id}"`);
    expect(markup).toContain(`id="${id}"`);
  }
  expect(markup).toContain('Mixed');
  expect(markup).toContain('13 ft');
  expect(save).not.toHaveBeenCalled();
});
