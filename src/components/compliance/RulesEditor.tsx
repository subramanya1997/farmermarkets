'use client';

import { useId, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarClock, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ChipGroup, Field, FieldErrorsContext, FieldGroup, TextArea, TextInput } from '@/components/vendor/fields';
import { PRODUCT_LABELS } from '@/components/organizer/editor/labels';
import { saveRulesAction, setPresetRuleAction } from '@/app/(app)/dashboard/markets/[slug]/vendors/paperwork/actions';
import { RULE_LIBRARY, RULE_PRESETS, type ProductCode } from '@/lib/complianceRules';
import { PRODUCT_CODES } from '@/lib/listingEdits';
import { MAX_CHECKLIST_ITEMS, checklistItemId, checklistItemSchema, type ChecklistItem } from '@/lib/vendorProfile';
import { cn } from '@/lib/utils';
import { appliesToLabel } from './bits';

const GREEN_SWITCH = 'origin-right scale-125 data-[state=checked]:bg-green-700 dark:data-[state=checked]:bg-green-600';
const CHOICE =
  'h-11 flex-1 rounded-full bg-white px-4 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 dark:bg-zinc-950 dark:text-zinc-300 ' +
  'focus-visible:border-green-700 focus-visible:ring-green-600/40 ' +
  'data-[state=on]:border-green-700 data-[state=on]:bg-green-700 data-[state=on]:text-white data-[state=on]:hover:bg-green-800 dark:data-[state=on]:border-green-600';

const PRESET_IDS = new Set(RULE_PRESETS.map((preset) => preset.id));

type Editing = { item: ChecklistItem; isNew: boolean } | null;

/**
 * The market's document rules. Common ones turn on with one tap and save
 * right away; the pencil opens who needs it, whether it needs an expiry date
 * and whether it is required. Mount with a `key` built from the saved items
 * so it starts over when the server has something new.
 */
export function RulesEditor({ slug, items, archivedIds }: { slug: string; items: ChecklistItem[]; archivedIds: string[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<ChecklistItem[]>(items);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Editing>(null);
  const [, startTransition] = useTransition();

  const byId = new Map(rows.map((item) => [item.id, item]));
  const custom = rows.filter((item) => !PRESET_IDS.has(item.id));
  const full = rows.length >= MAX_CHECKLIST_ITEMS;

  function toggle(presetId: string, on: boolean) {
    const preset = RULE_PRESETS.find((entry) => entry.id === presetId);
    if (!preset) return;
    const before = rows;
    setError(null);
    setBusy(presetId);
    // Show it at once; the server's answer confirms or undoes it.
    setRows(
      on
        ? [
            ...rows,
            {
              id: preset.id,
              label: preset.label,
              description: preset.description,
              required: true,
              ...(preset.applies_to.length ? { applies_to: preset.applies_to } : {}),
              ...(preset.needs_expiry ? { needs_expiry: true } : {}),
            },
          ]
        : rows.filter((item) => item.id !== presetId),
    );
    startTransition(async () => {
      try {
        const result = await setPresetRuleAction(slug, presetId, on);
        if (!result.ok) {
          setRows(before);
          setError(result.error);
        } else {
          router.refresh();
        }
      } catch {
        setRows(before);
        setError('That did not go through. Check your connection and try again.');
      } finally {
        setBusy(null);
      }
    });
  }

  async function saveAll(next: ChecklistItem[]): Promise<string | null> {
    try {
      const result = await saveRulesAction(slug, next);
      if (!result.ok) return result.error;
      setRows(next);
      router.refresh();
      return null;
    } catch {
      return 'That did not go through. Check your connection and try again.';
    }
  }

  function newRule() {
    setEditing({ item: { id: '', label: '', description: undefined, required: true }, isNew: true });
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Turn on what your market asks for. Each vendor is only asked for the rules that match what they sell, and we remind them before a
        document expires.
      </p>
      {error ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </p>
      ) : null}

      {RULE_LIBRARY.map((group) => (
        <section key={group.id} aria-labelledby={`rules-${group.id}`} className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
            <h2 id={`rules-${group.id}`} className="text-base font-semibold tracking-tight">
              {group.title}
            </h2>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{group.blurb}</p>
          </div>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {group.presets.map((preset) => {
              const active = byId.get(preset.id);
              return (
                <RuleRow
                  key={preset.id}
                  id={preset.id}
                  label={active?.label ?? preset.label}
                  description={active ? active.description : preset.description}
                  appliesTo={active ? active.applies_to : preset.applies_to}
                  needsExpiry={active ? Boolean(active.needs_expiry) : preset.needs_expiry}
                  optional={active ? !active.required : false}
                  on={Boolean(active)}
                  busy={busy === preset.id}
                  disabled={busy !== null || (!active && full)}
                  onToggle={(on) => toggle(preset.id, on)}
                  onEdit={active ? () => setEditing({ item: active, isNew: false }) : undefined}
                />
              );
            })}
          </ul>
        </section>
      ))}

      <section aria-labelledby="rules-own" className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
          <h2 id="rules-own" className="text-base font-semibold tracking-tight">
            Your own rules
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Anything your market asks for that is not in the list above.</p>
        </div>
        {custom.length > 0 ? (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {custom.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                <RuleText label={item.label} description={item.description} appliesTo={item.applies_to} needsExpiry={Boolean(item.needs_expiry)} optional={!item.required} />
                <Button type="button" variant="outline" className="h-11 shrink-0 sm:h-9" onClick={() => setEditing({ item, isNew: false })} aria-label={`Edit ${item.label}`}>
                  <Pencil aria-hidden="true" />
                  Edit
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap items-center gap-3 px-4 py-3">
          <Button
            type="button"
            variant="outline"
            onClick={newRule}
            disabled={full}
            className="h-11 border-dashed px-4 text-green-800 hover:bg-green-50 hover:text-green-900 dark:text-green-400 dark:hover:bg-green-950/30"
          >
            <Plus aria-hidden="true" />
            Add your own rule
          </Button>
          {full ? <span className="text-xs text-zinc-500 dark:text-zinc-400">A market can have up to {MAX_CHECKLIST_ITEMS} rules.</span> : null}
        </div>
      </section>

      {editing ? (
        <RuleDialog
          key={editing.item.id || 'new'}
          editing={editing}
          onClose={() => setEditing(null)}
          onSave={async (item) => {
            let saved = item;
            if (editing.isNew) {
              const taken = [...archivedIds, ...PRESET_IDS, ...rows.map((row) => row.id)];
              saved = { ...item, id: checklistItemId(item.label, taken) };
            }
            const next = editing.isNew ? [...rows, saved] : rows.map((row) => (row.id === saved.id ? saved : row));
            return saveAll(next);
          }}
          onRemove={editing.isNew ? undefined : () => saveAll(rows.filter((row) => row.id !== editing.item.id))}
        />
      ) : null}
    </div>
  );
}

function RuleText({
  label,
  description,
  appliesTo,
  needsExpiry,
  optional,
}: {
  label: string;
  description?: string;
  appliesTo?: readonly string[];
  needsExpiry: boolean;
  optional: boolean;
}) {
  return (
    <div className="min-w-0 flex-1">
      <p className="text-sm font-medium break-words text-zinc-900 dark:text-zinc-100">{label}</p>
      {description ? <p className="mt-0.5 text-sm break-words text-zinc-600 dark:text-zinc-400">{description}</p> : null}
      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
        <span>For: {appliesToLabel(appliesTo)}</span>
        {needsExpiry ? (
          <span className="inline-flex items-center gap-1">
            <CalendarClock aria-hidden="true" className="size-3.5" />
            Expiry date
          </span>
        ) : null}
        {optional ? <span>Optional</span> : null}
      </p>
    </div>
  );
}

function RuleRow({
  id,
  label,
  description,
  appliesTo,
  needsExpiry,
  optional,
  on,
  busy,
  disabled,
  onToggle,
  onEdit,
}: {
  id: string;
  label: string;
  description?: string;
  appliesTo?: readonly string[];
  needsExpiry: boolean;
  optional: boolean;
  on: boolean;
  busy: boolean;
  disabled: boolean;
  onToggle: (on: boolean) => void;
  onEdit?: () => void;
}) {
  const switchId = useId();
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Label htmlFor={switchId} className="min-w-0 flex-1 items-start font-normal">
        <RuleText label={label} description={description} appliesTo={appliesTo} needsExpiry={needsExpiry} optional={optional} />
      </Label>
      {onEdit ? (
        <Button type="button" variant="ghost" className="size-11 shrink-0 text-zinc-500" onClick={onEdit} aria-label={`Edit ${label}`} title="Edit">
          <Pencil aria-hidden="true" />
        </Button>
      ) : null}
      <span className="flex w-12 shrink-0 items-center justify-end pr-1">
        {busy ? <Loader2 aria-hidden="true" className="mr-2 size-4 animate-spin text-zinc-400" /> : null}
        <Switch id={switchId} checked={on} disabled={disabled} onCheckedChange={onToggle} className={GREEN_SWITCH} data-rule={id} />
      </span>
    </li>
  );
}

function RuleDialog({
  editing,
  onClose,
  onSave,
  onRemove,
}: {
  editing: NonNullable<Editing>;
  onClose: () => void;
  onSave: (item: ChecklistItem) => Promise<string | null>;
  onRemove?: () => Promise<string | null>;
}) {
  const expiryId = useId();
  const { item, isNew } = editing;
  const [label, setLabel] = useState(item.label);
  const [description, setDescription] = useState(item.description ?? '');
  const [everyone, setEveryone] = useState(!item.applies_to || item.applies_to.length === 0);
  const [products, setProducts] = useState<ProductCode[]>(item.applies_to ?? []);
  const [needsExpiry, setNeedsExpiry] = useState(Boolean(item.needs_expiry));
  const [required, setRequired] = useState(item.required);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  function save() {
    setError(null);
    const fieldErrors: Record<string, string> = {};
    if (!everyone && products.length === 0) fieldErrors.applies_to = 'Pick at least one, or choose Every vendor';
    const candidate = {
      id: item.id || 'new-rule',
      label,
      description,
      required,
      ...(!everyone && products.length ? { applies_to: products } : {}),
      ...(needsExpiry ? { needs_expiry: true } : {}),
    };
    const parsed = checklistItemSchema.safeParse(candidate);
    if (!parsed.success) for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0] ?? '')] ??= issue.message;
    setErrors(fieldErrors);
    if (!parsed.success || Object.keys(fieldErrors).length) return;
    startSaving(async () => {
      const problem = await onSave({ ...parsed.data, id: item.id });
      if (problem) setError(problem);
      else onClose();
    });
  }

  function remove() {
    if (!onRemove) return;
    setError(null);
    startSaving(async () => {
      const problem = await onRemove();
      if (problem) setError(problem);
      else onClose();
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:p-6">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle>{isNew ? 'Add a rule' : 'Edit rule'}</DialogTitle>
          <DialogDescription>What vendors send, and which vendors need it.</DialogDescription>
        </DialogHeader>
        <FieldErrorsContext.Provider value={errors}>
          <form
            className="flex flex-col gap-5"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <Field label="Name" path="label">
              {(control) => <TextInput {...control} value={label} maxLength={80} placeholder="Liability insurance" onChange={(event) => setLabel(event.target.value)} />}
            </Field>
            <Field label="Short description" optional path="description">
              {(control) => (
                <TextArea {...control} value={description} maxLength={300} rows={2} className="min-h-20" placeholder="What it is and what it must show." onChange={(event) => setDescription(event.target.value)} />
              )}
            </Field>

            <FieldGroup legend="Who needs it?" path="applies_to">
              <ToggleGroup
                type="single"
                variant="outline"
                spacing={2}
                value={everyone ? 'everyone' : 'some'}
                onValueChange={(value) => {
                  if (value) setEveryone(value === 'everyone');
                }}
                className="w-full"
              >
                <ToggleGroupItem value="everyone" className={CHOICE}>
                  Every vendor
                </ToggleGroupItem>
                <ToggleGroupItem value="some" className={CHOICE}>
                  By product
                </ToggleGroupItem>
              </ToggleGroup>
              {everyone ? null : (
                <div className="mt-2">
                  <p className="mb-2 text-xs text-zinc-500 dark:text-zinc-400">Only vendors who sell any of these are asked for it.</p>
                  <ChipGroup options={PRODUCT_CODES} labels={PRODUCT_LABELS} value={products} onChange={setProducts} />
                </div>
              )}
            </FieldGroup>

            <div className="flex min-h-11 items-center justify-between gap-4">
              <Label htmlFor={expiryId} className="flex min-w-0 flex-col items-start gap-0.5 leading-5">
                <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Needs an expiry date</span>
                <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">Vendors say when it runs out, and we remind them before it does.</span>
              </Label>
              <Switch id={expiryId} checked={needsExpiry} onCheckedChange={setNeedsExpiry} className={GREEN_SWITCH} />
            </div>

            <FieldGroup legend="Do vendors have to send it?" path="required">
              <ToggleGroup
                type="single"
                variant="outline"
                spacing={2}
                value={required ? 'required' : 'optional'}
                onValueChange={(value) => {
                  if (value) setRequired(value === 'required');
                }}
                className="w-full"
              >
                <ToggleGroupItem value="required" className={CHOICE}>
                  Required
                </ToggleGroupItem>
                <ToggleGroupItem value="optional" className={CHOICE}>
                  Optional
                </ToggleGroupItem>
              </ToggleGroup>
            </FieldGroup>

            {error ? (
              <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">
                {error}
              </p>
            ) : null}
            <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:items-center">
              {onRemove ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={saving}
                  onClick={remove}
                  className={cn('h-12 w-full text-red-700 hover:bg-red-50 hover:text-red-800 sm:mr-auto sm:h-10 sm:w-auto dark:text-red-400 dark:hover:bg-red-950/40')}
                >
                  <Trash2 aria-hidden="true" />
                  Remove rule
                </Button>
              ) : null}
              <Button type="button" variant="outline" disabled={saving} onClick={onClose} className="h-12 w-full sm:h-10 sm:w-auto">
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="h-12 w-full bg-green-700 text-white hover:bg-green-800 sm:h-10 sm:w-auto dark:bg-green-700 dark:hover:bg-green-600">
                {saving ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
                {saving ? 'Saving' : 'Save rule'}
              </Button>
            </DialogFooter>
          </form>
        </FieldErrorsContext.Provider>
      </DialogContent>
    </Dialog>
  );
}
