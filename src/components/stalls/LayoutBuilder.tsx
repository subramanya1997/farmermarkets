'use client';

import dynamic from 'next/dynamic';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowDown, ArrowUp, Loader2, MapPinned, Minus, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { saveStallLayoutAction } from '@/app/(app)/dashboard/markets/[slug]/stalls/actions';
import {
  DEFAULT_STALL_FEET,
  FEATURE_LABEL,
  MAX_ROWS,
  MAX_STALLS_PER_ROW,
  STALL_FEATURES,
  STALL_WIDTHS,
  layoutOnMap,
  makeRow,
  nextRowName,
  placeRowsNear,
  renameRow,
  resizeRow,
  stallCount,
  type Stall,
  type StallFeature,
  type StallLayout,
  type StallRow,
} from '@/lib/stallRules';
import { layoutProblem } from '@/lib/stallLayoutSchema';
import { cn } from '@/lib/utils';
import { CARD, FeatureIcons, GREEN_BUTTON, plural } from './bits';

/** MapLibre touches `window` on import, so the row placer loads in the browser only. */
const RowMapEditor = dynamic(() => import('./RowMapEditor'), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-[#f6f6f2] dark:bg-zinc-900" />,
});

const NATIVE_SELECT =
  'h-11 rounded-md border border-zinc-300 bg-white px-2 text-base text-zinc-900 outline-none focus-visible:ring-2 focus-visible:ring-green-700/40 sm:h-9 sm:text-sm dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100';

const QUICK_STARTS = [
  { label: '1 row of 10', rows: 1, stalls: 10 },
  { label: '2 rows of 10', rows: 2, stalls: 10 },
  { label: '3 rows of 12', rows: 3, stalls: 12 },
];

/** A row's shared front width, or null when its stalls differ. */
function rowWidth(row: StallRow): number | null {
  const first = row.stalls[0]?.width ?? DEFAULT_STALL_FEET;
  return row.stalls.every((stall) => stall.width === first) ? first : null;
}

/**
 * The stall layout builder. Step one is rows: add a row, say how many
 * stalls, and the labels number themselves (tap any stall to rename it, set
 * its size or note power and shade). Step two, optional, drops those rows on
 * the real map. Nothing is saved until "Save layout", so an organizer can
 * try things freely.
 */
export function LayoutBuilder({
  slug,
  layout,
  pin,
  assignedStallIds,
  onSaved,
}: {
  slug: string;
  layout: StallLayout;
  pin: { lat: number; lon: number } | null;
  /** Stalls that have a vendor on some plan, to warn before one is removed. */
  assignedStallIds: readonly string[];
  onSaved?: () => void;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<StallLayout>(layout);
  const [saved, setSaved] = useState<StallLayout>(layout);
  const [editing, setEditing] = useState<{ rowId: string; stallId: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const total = stallCount(draft);
  const onMap = layoutOnMap(draft);
  const keptIds = new Set(draft.rows.flatMap((row) => row.stalls.map((stall) => stall.id)));
  const losing = assignedStallIds.filter((id) => !keptIds.has(id)).length;

  function change(rows: StallRow[]) {
    setDraft({ rows });
    setNotice(null);
    setError(null);
  }

  function updateRow(rowId: string, update: (row: StallRow) => StallRow) {
    change(draft.rows.map((row) => (row.id === rowId ? update(row) : row)));
  }

  function addRow(count?: number) {
    const last = draft.rows[draft.rows.length - 1];
    const row = makeRow(nextRowName(draft.rows), count ?? last?.stalls.length ?? 10, last ? (rowWidth(last) ?? DEFAULT_STALL_FEET) : DEFAULT_STALL_FEET);
    // Once rows are on the map, a new one lands there too, next to the pin.
    const rows = [...draft.rows, row];
    change(onMap && pin ? placeRowsNear({ rows }, pin).rows : rows);
  }

  function quickStart(rows: number, stalls: number) {
    const made: StallRow[] = [];
    for (let index = 0; index < rows; index += 1) made.push(makeRow(nextRowName(made), stalls));
    change(made);
  }

  function moveRow(index: number, by: number) {
    const rows = [...draft.rows];
    const [row] = rows.splice(index, 1);
    rows.splice(index + by, 0, row);
    change(rows);
  }

  function save() {
    const problem = layoutProblem(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await saveStallLayoutAction(slug, draft);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(draft);
      setNotice('Layout saved.');
      onSaved?.();
      router.refresh();
    });
  }

  const editingRow = editing ? draft.rows.find((row) => row.id === editing.rowId) : undefined;
  const editingStall = editingRow?.stalls.find((stall) => stall.id === editing?.stallId);

  return (
    <div className="flex min-w-0 flex-col gap-4 pb-24">
      {draft.rows.length === 0 ? (
        <section className={cn(CARD, 'p-4 sm:p-6')}>
          <h2 className="text-lg font-semibold tracking-tight">Start your layout</h2>
          <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            Pick a starting point. You can add rows, change how many stalls each has and rename any stall afterwards.
          </p>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            {QUICK_STARTS.map((start) => (
              <Button key={start.label} type="button" variant="outline" className="h-12 text-base sm:h-11 sm:text-sm" onClick={() => quickStart(start.rows, start.stalls)}>
                {start.label}
              </Button>
            ))}
          </div>
        </section>
      ) : (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {plural(draft.rows.length, 'row', 'rows')}, {plural(total, 'stall', 'stalls')}. Tap a stall to rename it, change its size or note power and shade.
        </p>
      )}

      {draft.rows.map((row, index) => (
        <RowCard
          key={row.id}
          row={row}
          first={index === 0}
          last={index === draft.rows.length - 1}
          onRename={(name) => updateRow(row.id, (current) => renameRow(current, name))}
          onResize={(count) => updateRow(row.id, (current) => resizeRow(current, count))}
          onWidth={(width) => updateRow(row.id, (current) => ({ ...current, stalls: current.stalls.map((stall) => ({ ...stall, width })) }))}
          onMove={(by) => moveRow(index, by)}
          onRemove={() => change(draft.rows.filter((item) => item.id !== row.id))}
          onEditStall={(stallId) => setEditing({ rowId: row.id, stallId })}
        />
      ))}

      {draft.rows.length > 0 && draft.rows.length < MAX_ROWS ? (
        <Button type="button" variant="outline" className="h-12 w-full border-dashed text-base sm:h-11 sm:text-sm" onClick={() => addRow()}>
          <Plus aria-hidden="true" />
          Add a row
        </Button>
      ) : null}

      {draft.rows.length > 0 ? (
        <section className={cn(CARD, 'overflow-hidden')}>
          <div className="p-4 sm:p-5">
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
              <MapPinned aria-hidden="true" className="size-4 text-green-700 dark:text-green-400" />
              Put it on the map
              <span className="text-sm font-normal text-zinc-500 dark:text-zinc-400">(optional)</span>
            </h2>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {onMap
                ? 'Drag the green handle to move a row. Drag the white handle at its far end to turn it. Use two fingers to move the map.'
                : 'Shoppers see your stalls where they really stand. Rows start beside your market’s pin and you drag them into place.'}
            </p>
            {!pin ? (
              <div className="mt-3">
                <FormAlert tone="info">Your listing has no pin on the map yet. Add one under Listing, Name and location, then come back.</FormAlert>
              </div>
            ) : onMap ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {draft.rows.some((row) => !row.map) ? (
                  <Button type="button" variant="outline" className="h-11 sm:h-9" onClick={() => change(placeRowsNear(draft, pin).rows)}>
                    Add the other rows
                  </Button>
                ) : null}
                <Button type="button" variant="ghost" className="h-11 text-zinc-600 sm:h-9 dark:text-zinc-400" onClick={() => change(draft.rows.map((row) => ({ ...row, map: undefined })))}>
                  Take rows off the map
                </Button>
              </div>
            ) : (
              <Button type="button" className={cn('mt-3 h-12 w-full text-base sm:h-10 sm:w-auto sm:text-sm', GREEN_BUTTON)} onClick={() => change(placeRowsNear(draft, pin).rows)}>
                <MapPinned aria-hidden="true" />
                Place rows on the map
              </Button>
            )}
          </div>
          {pin && onMap ? (
            <div className="h-[26rem] border-t border-zinc-200 dark:border-zinc-800">
              <RowMapEditor rows={draft.rows} pin={pin} onChange={change} />
            </div>
          ) : null}
        </section>
      ) : null}

      {notice && !dirty ? <FormAlert tone="success">{notice}</FormAlert> : null}

      {dirty ? (
        <div className="sticky bottom-2 z-10 flex flex-col gap-2 rounded-xl border border-zinc-200 bg-white/95 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center dark:border-zinc-700 dark:bg-zinc-900/95">
          <div className="min-w-0 flex-1 text-sm">
            {error ? (
              <p role="alert" className="font-medium text-red-700 dark:text-red-400">
                {error}
              </p>
            ) : losing > 0 ? (
              <p className="text-amber-900 dark:text-amber-200">
                {losing === 1 ? 'A stall you removed has a vendor in it.' : `${losing} stalls you removed have vendors in them.`} They will need a new stall.
              </p>
            ) : (
              <p className="text-zinc-600 dark:text-zinc-400">You have changes that are not saved yet.</p>
            )}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="h-11 flex-1 sm:h-9 sm:flex-none" disabled={pending} onClick={() => change(saved.rows)}>
              Discard
            </Button>
            <Button type="button" className={cn('h-11 flex-1 sm:h-9 sm:flex-none', GREEN_BUTTON)} disabled={pending} onClick={save}>
              {pending ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
              {pending ? 'Saving' : 'Save layout'}
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog open={Boolean(editingStall)} onOpenChange={(open) => (open ? null : setEditing(null))}>
        {editingRow && editingStall ? (
          <StallEditor
            key={editingStall.id}
            stall={editingStall}
            rowName={editingRow.name}
            onChange={(next) => updateRow(editingRow.id, (row) => ({ ...row, stalls: row.stalls.map((stall) => (stall.id === next.id ? next : stall)) }))}
          />
        ) : null}
      </Dialog>
    </div>
  );
}

function RowCard({
  row,
  first,
  last,
  onRename,
  onResize,
  onWidth,
  onMove,
  onRemove,
  onEditStall,
}: {
  row: StallRow;
  first: boolean;
  last: boolean;
  onRename: (name: string) => void;
  onResize: (count: number) => void;
  onWidth: (width: number) => void;
  onMove: (by: number) => void;
  onRemove: () => void;
  onEditStall: (stallId: string) => void;
}) {
  const width = rowWidth(row);
  const nameId = `row-name-${row.id}`;
  const widthId = `row-width-${row.id}`;
  return (
    <section aria-label={`Row ${row.name}`} className={cn(CARD, 'p-4 sm:p-5')}>
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        <div className="flex w-24 flex-col gap-1.5">
          <Label htmlFor={nameId}>Row</Label>
          <Input id={nameId} value={row.name} maxLength={24} onChange={(event) => onRename(event.target.value)} className="h-11 text-base sm:h-9 sm:text-sm" />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm leading-none font-medium">Stalls</span>
          <div className="flex items-center gap-1">
            <Button type="button" variant="outline" size="icon" className="size-11 sm:size-9" aria-label={`One stall fewer in row ${row.name}`} disabled={row.stalls.length <= 1} onClick={() => onResize(row.stalls.length - 1)}>
              <Minus aria-hidden="true" />
            </Button>
            <span aria-live="polite" className="w-9 text-center text-base font-semibold tabular-nums">
              {row.stalls.length}
            </span>
            <Button type="button" variant="outline" size="icon" className="size-11 sm:size-9" aria-label={`One more stall in row ${row.name}`} disabled={row.stalls.length >= MAX_STALLS_PER_ROW} onClick={() => onResize(row.stalls.length + 1)}>
              <Plus aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={widthId}>Stall size</Label>
          <select id={widthId} className={NATIVE_SELECT} value={width ?? ''} onChange={(event) => onWidth(Number(event.target.value))}>
            {width === null ? <option value="">Mixed</option> : null}
            {STALL_WIDTHS.map((feet) => (
              <option key={feet} value={feet}>
                {feet} ft wide
              </option>
            ))}
          </select>
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button type="button" variant="ghost" size="icon" className="size-11 sm:size-9" aria-label={`Move row ${row.name} up`} disabled={first} onClick={() => onMove(-1)}>
            <ArrowUp aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="size-11 sm:size-9" aria-label={`Move row ${row.name} down`} disabled={last} onClick={() => onMove(1)}>
            <ArrowDown aria-hidden="true" />
          </Button>
          <Button type="button" variant="ghost" size="icon" className="size-11 text-zinc-500 hover:text-red-700 sm:size-9" aria-label={`Remove row ${row.name}`} onClick={onRemove}>
            <Trash2 aria-hidden="true" />
          </Button>
        </div>
      </div>
      <ul className="mt-4 flex flex-wrap gap-1.5">
        {row.stalls.map((stall) => (
          <li key={stall.id}>
            <button
              type="button"
              onClick={() => onEditStall(stall.id)}
              aria-label={`Edit stall ${stall.label}`}
              className="flex h-11 min-w-12 flex-col items-center justify-center rounded-md border border-zinc-300 bg-white px-1.5 text-sm font-semibold tabular-nums outline-none hover:border-green-700 focus-visible:ring-2 focus-visible:ring-green-700/40 dark:border-zinc-700 dark:bg-zinc-900"
            >
              {stall.label}
              {stall.features.length || stall.note ? (
                <span className="flex items-center gap-0.5">
                  <FeatureIcons features={stall.features} className="[&_svg]:size-2.5" />
                  {stall.note ? <span aria-hidden="true" className="size-1 rounded-full bg-amber-500" /> : null}
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function StallEditor({ stall, rowName, onChange }: { stall: Stall; rowName: string; onChange: (stall: Stall) => void }) {
  const toggle = (feature: StallFeature, on: boolean) =>
    onChange({ ...stall, features: STALL_FEATURES.filter((item) => (item === feature ? on : stall.features.includes(item))) });
  return (
    <DialogContent className="sm:max-w-md">
      <DialogHeader>
        <DialogTitle>Stall {stall.label || 'without a label'}</DialogTitle>
        <DialogDescription>In row {rowName}. Changes apply once you save the layout.</DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="stall-label">Label</Label>
          <Input id="stall-label" value={stall.label} maxLength={12} onChange={(event) => onChange({ ...stall, label: event.target.value })} className="h-11 text-base sm:h-9 sm:text-sm" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="stall-width">Width</Label>
            <select id="stall-width" className={NATIVE_SELECT} value={stall.width} onChange={(event) => onChange({ ...stall, width: Number(event.target.value) })}>
              {[...new Set([...STALL_WIDTHS, stall.width])].sort((a, b) => a - b).map((feet) => (
                <option key={feet} value={feet}>
                  {feet} ft
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="stall-depth">Depth</Label>
            <select id="stall-depth" className={NATIVE_SELECT} value={stall.depth} onChange={(event) => onChange({ ...stall, depth: Number(event.target.value) })}>
              {[...new Set([...STALL_WIDTHS, stall.depth])].sort((a, b) => a - b).map((feet) => (
                <option key={feet} value={feet}>
                  {feet} ft
                </option>
              ))}
            </select>
          </div>
        </div>
        <fieldset>
          <legend className="text-sm font-medium">This stall has</legend>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {STALL_FEATURES.map((feature) => {
              const id = `stall-feature-${feature}`;
              return (
                <label key={feature} htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-zinc-200 px-3 text-sm dark:border-zinc-800">
                  <Checkbox id={id} checked={stall.features.includes(feature)} onCheckedChange={(checked) => toggle(feature, checked === true)} />
                  {FEATURE_LABEL[feature]}
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="stall-note">
            Note <span className="font-normal text-zinc-500 dark:text-zinc-400">(optional)</span>
          </Label>
          <Input id="stall-note" value={stall.note ?? ''} maxLength={120} placeholder="Next to the info tent" onChange={(event) => onChange({ ...stall, note: event.target.value || undefined })} className="h-11 text-base sm:h-9 sm:text-sm" />
        </div>
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" className={cn('h-11 w-full sm:h-9 sm:w-auto', GREEN_BUTTON)}>
            Done
          </Button>
        </DialogClose>
      </DialogFooter>
    </DialogContent>
  );
}
