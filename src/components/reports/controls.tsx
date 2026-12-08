'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Copy, Loader2, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { SALES_SPLITS, SPLIT_HINTS, SPLIT_LABELS, type SalesSettings, type SalesSplit } from '@/lib/salesRules';

type Result = { ok: true; message?: string } | { ok: false; error: string };

/** Copies the summary paragraph, for pasting into a grant or board report. */
export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      className="h-11 w-full sm:h-9 sm:w-auto print:hidden"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      <span aria-live="polite">{copied ? 'Copied' : 'Copy this paragraph'}</span>
    </Button>
  );
}

export function PrintButton() {
  return (
    <Button type="button" onClick={() => window.print()} className="h-11 bg-green-700 px-5 text-white hover:bg-green-800 print:hidden dark:bg-green-700 dark:hover:bg-green-600">
      <Printer aria-hidden="true" />
      Print or save as PDF
    </Button>
  );
}

/**
 * What the market asks its vendors: reporting on or off, and which parts of
 * the split show on the form. The total is always asked. Saves on its own
 * button so a stray tap changes nothing.
 */
export function SalesSettingsCard({ settings, save }: { settings: SalesSettings; save: (input: unknown) => Promise<Result> }) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(settings.enabled);
  const [splits, setSplits] = useState<SalesSplit[]>(settings.splits);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, startTransition] = useTransition();
  const changed = enabled !== settings.enabled || splits.join() !== settings.splits.join();

  function toggle(split: SalesSplit, on: boolean) {
    setResult(null);
    setSplits((current) => SALES_SPLITS.filter((code) => (code === split ? on : current.includes(code))));
  }

  function submit() {
    setResult(null);
    startTransition(async () => {
      try {
        const outcome = await save({ enabled, splits });
        setResult(outcome);
        if (outcome.ok) router.refresh();
      } catch {
        setResult({ ok: false, error: 'That did not go through. Check your connection and try again.' });
      }
    });
  }

  return (
    <section aria-labelledby="sales-settings" className="flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900 print:hidden">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 id="sales-settings" className="text-base font-semibold tracking-tight">
            Ask vendors for their sales
          </h3>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
            After each market day, listed vendors are asked for their total. Only you and that vendor see it.
          </p>
        </div>
        <Switch
          checked={enabled}
          onCheckedChange={(next) => {
            setResult(null);
            setEnabled(next);
          }}
          aria-labelledby="sales-settings"
        />
      </div>

      {enabled ? (
        <fieldset className="flex flex-col gap-1 border-t border-zinc-200 pt-3 dark:border-zinc-800">
          <legend className="float-left mb-1 w-full text-sm font-medium text-zinc-900 dark:text-zinc-100">Also ask how it was paid</legend>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Optional for vendors. Pick only what your funders need.</p>
          {SALES_SPLITS.map((split) => (
            <Label key={split} htmlFor={`split-${split}`} className="flex min-h-11 cursor-pointer items-center gap-3 font-normal">
              <Checkbox id={`split-${split}`} checked={splits.includes(split)} onCheckedChange={(on) => toggle(split, on === true)} />
              <span className="flex min-w-0 flex-col">
                <span className="text-sm text-zinc-900 dark:text-zinc-100">{SPLIT_LABELS[split]}</span>
                <span className="text-xs text-zinc-500 dark:text-zinc-400">{SPLIT_HINTS[split]}</span>
              </span>
            </Label>
          ))}
        </fieldset>
      ) : null}

      {result ? <FormAlert tone={result.ok ? 'success' : 'error'}>{result.ok ? (result.message ?? 'Saved.') : result.error}</FormAlert> : null}

      {changed ? (
        <Button type="button" onClick={submit} disabled={pending} className="h-11 w-full bg-green-700 text-white hover:bg-green-800 sm:w-fit sm:px-5 dark:bg-green-700 dark:hover:bg-green-600">
          {pending ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
          Save
        </Button>
      ) : null}
    </section>
  );
}
