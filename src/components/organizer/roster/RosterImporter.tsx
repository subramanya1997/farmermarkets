'use client';

import { useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, FileUp, LoaderCircle, Send, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { PRODUCT_LABELS } from '@/components/admin/format';
import {
  MAX_ROSTER_CHARS,
  MAX_ROSTER_ROWS,
  ROSTER_FIELDS,
  ROSTER_FIELD_LABELS,
  buildRoster,
  guessMapping,
  parseTable,
  type RosterField,
  type RosterTable,
} from '@/lib/rosterImport';
import { cn } from '@/lib/utils';
import { importRosterAction } from '@/app/(app)/dashboard/markets/[slug]/roster/actions';

const PRIMARY = 'bg-green-700 text-white hover:bg-green-800 dark:bg-green-600 dark:hover:bg-green-700';
const SAMPLE = 'Name, Email\nHill Farm, pat@example.com';

function focusReview(node: HTMLHeadingElement | null) {
  node?.focus();
}

type Done = { message: string; skipped: { email: string; reason: string }[] };

/**
 * Paste or upload, confirm the columns, send. The browser only prepares the
 * rows; the server validates every one again before it invites anyone.
 */
export function RosterImporter({ slug, marketName, emailsLeftToday, existing }: { slug: string; marketName: string; emailsLeftToday: number; existing: string[] }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [table, setTable] = useState<RosterTable | null>(null);
  const [mapping, setMapping] = useState<RosterField[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [sending, startSending] = useTransition();

  const built = useMemo(() => (table ? buildRoster(table, mapping) : null), [table, mapping]);

  const known = useMemo(() => new Set(existing), [existing]);
  const candidates = built?.rows.filter((row) => !known.has(row.email)) ?? [];
  const selected = candidates.filter((row) => !excluded.has(row.email));
  const tooMany = selected.length > emailsLeftToday;

  function read(source: string) {
    setError(null);
    setDone(null);
    if (source.length > MAX_ROSTER_CHARS) {
      setError('List too large. Split it into smaller files or pastes.');
      return;
    }
    setText(source);
    const parsed = parseTable(source);
    if (parsed.rows.length === 0) {
      setError('Paste at least one vendor, with an email address.');
      return;
    }
    const guess = guessMapping(parsed);
    setTable(parsed);
    setMapping(guess);
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_ROSTER_CHARS * 2) {
      setError('That file is too big. Export just the vendor list, or import it in pieces.');
      return;
    }
    try {
      read(await file.text());
    } catch {
      setError('Couldn’t open this file. Paste the rows instead.');
    }
  }

  function setField(column: number, field: RosterField) {
    setError(null);
    setMapping((current) =>
      current.map((existing, index) => {
        if (index === column) return field;
        // One column each for the email, the name and the products.
        return existing === field && field !== 'keep' && field !== 'skip' ? 'keep' : existing;
      }),
    );
  }

  function send() {
    if (!selected.length || tooMany || sending) return;
    setError(null);
    startSending(async () => {
      try {
        const result = await importRosterAction(slug, selected);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setDone({ message: result.message, skipped: result.skipped });
        setTable(null);
        setText('');
        setExcluded(new Set());
        router.refresh();
      } catch {
        setError('That did not go through. Check your connection and try again.');
      }
    });
  }

  const alert = error ? (
    <p role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {error}
    </p>
  ) : null;

  if (table && built) {
    const columns = table.headers.map((header, index) => ({ header, index, sample: table.rows.find((row) => row[index])?.[index] ?? '' })).filter((column) => column.sample);
    const duplicates = built.rows.length - candidates.length;
    const missingEmail = !mapping.includes('email');
    return (
      <section aria-labelledby="roster-confirm" className="space-y-4 rounded-xl border bg-white p-4 shadow-xs dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-2">
          <h2 id="roster-confirm" tabIndex={-1} ref={focusReview} className="font-semibold outline-none">Review invitations</h2>
          <Button type="button" variant="ghost" disabled={sending} className="h-11" onClick={() => {
            setError(null);
            setTable(null);
          }}>
            <ArrowLeft aria-hidden="true" /> Edit list
          </Button>
        </div>
        {missingEmail ? <p role="alert" className="text-sm text-amber-800 dark:text-amber-300">Choose the email column below.</p> : null}
        <details open={!table.hadHeader || missingEmail || mapping.includes('keep') || mapping.includes('skip')} className="rounded-lg border">
          <summary className="cursor-pointer px-3 py-3 text-sm">
            {missingEmail ? 'Match columns' : 'Check spreadsheet columns'}
          </summary>
          <ul className="divide-y border-t">
            {columns.map((column) => (
              <li key={column.index} className="flex items-center gap-3 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{column.header}</p>
                  <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{column.sample}</p>
                </div>
                <Select disabled={sending} value={mapping[column.index] ?? 'skip'} onValueChange={(value) => setField(column.index, value as RosterField)}>
                  <SelectTrigger aria-label={`What is the column ${column.header}?`} className="h-11 w-40 shrink-0 sm:h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ROSTER_FIELDS.map((field) => (
                      <SelectItem key={field} value={field}>
                        {ROSTER_FIELD_LABELS[field]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </li>
            ))}
          </ul>
        </details>

        {duplicates > 0 ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{duplicates} already on your invitation list. Skipped.</p>
        ) : null}

        {!missingEmail && (built.problems.length > 0 || built.overflow > 0) ? (
          <details open={built.problems.length <= 5} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
            <summary className="cursor-pointer py-1 font-medium">
              {built.problems.length + built.overflow} {built.problems.length + built.overflow === 1 ? 'row' : 'rows'} left out
            </summary>
            <ul className="mt-1 space-y-1 pb-1 text-xs">
              {built.problems.slice(0, 30).map((problem) => (
                <li key={problem.row} className="break-words">
                  Row {problem.row}: {problem.reason}
                  {problem.value ? ` (${problem.value})` : ''}
                </li>
              ))}
              {built.problems.length > 30 ? <li>And {built.problems.length - 30} more.</li> : null}
              {built.overflow > 0 ? (
                <li>
                  {built.overflow} past the first {MAX_ROSTER_ROWS}. Import those next.
                </li>
              ) : null}
            </ul>
          </details>
        ) : null}

        {candidates.length > 0 ? (
          <fieldset disabled={sending} className="min-w-0">
            <legend aria-live="polite" className="mb-2 text-sm font-medium">
              {selected.length} of {candidates.length} selected
            </legend>
            <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border">
              {candidates.map((row) => (
                <li key={row.email}>
                  <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800">
                    <input
                      type="checkbox"
                      checked={!excluded.has(row.email)}
                      onChange={() => setExcluded((previous) => {
                        const next = new Set(previous);
                        if (next.has(row.email)) next.delete(row.email);
                        else next.add(row.email);
                        return next;
                      })}
                      className="size-5 shrink-0 accent-green-700"
                    />
                    <span className="min-w-0 wrap-anywhere">
                      {row.name ? <span className="block font-medium">{row.name}</span> : null}
                      <span className="block">{row.email}</span>
                      {row.products.length ? (
                        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                          {row.products.map((code) => PRODUCT_LABELS[code]).join(' · ')}
                        </span>
                      ) : null}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : null}
        {tooMany ? (
          <p role="alert" className="text-sm text-amber-900 dark:text-amber-200">
            {emailsLeftToday ? `Select up to ${emailsLeftToday} more today.` : 'Daily invitation limit reached. Try tomorrow.'}
          </p>
        ) : null}
        {alert}
        {candidates.length ? (
          <>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">One email per selected vendor from {marketName}.</p>
            <Button type="button" className={cn(PRIMARY, 'h-11 w-full sm:w-auto')} disabled={sending || !selected.length || tooMany} onClick={send}>
              {sending ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Send aria-hidden="true" />}
              {sending ? 'Sending' : `Send ${selected.length} ${selected.length === 1 ? 'invitation' : 'invitations'}`}
            </Button>
          </>
        ) : null}
      </section>
    );
  }

  return (
    <section aria-labelledby="roster-paste" className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
      {done ? (
        <div role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-sm text-green-950 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-100">
          <p className="flex items-start gap-2 font-medium">
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {done.message}
          </p>
          {done.skipped.length > 0 ? (
            <ul className="mt-1.5 space-y-0.5 pl-6 text-xs">
              {done.skipped.slice(0, 20).map((row) => (
                <li key={row.email} className="break-all">
                  {row.email}: {row.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <div className="space-y-2">
        <Label htmlFor="roster-text" id="roster-paste">Paste vendor emails or spreadsheet rows</Label>
        <Textarea
          id="roster-text"
          autoFocus={Boolean(text)}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          onPaste={(event) => {
            // Pasting is the whole first step: go straight to the confirm screen.
            const pasted = event.clipboardData.getData('text');
            if (pasted.includes('@') && !text.trim()) {
              event.preventDefault();
              read(pasted);
            }
          }}
          rows={6}
          spellCheck={false}
          placeholder={SAMPLE}
          className="min-h-32 text-base sm:text-sm"
        />
      </div>
      {alert}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" className={cn(PRIMARY, 'h-11')} disabled={!text.trim()} onClick={() => read(text)}>
          Review invitations
        </Button>
        <Button type="button" variant="outline" className="h-11" onClick={() => fileRef.current?.click()}>
          <FileUp aria-hidden="true" />
          Upload CSV
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            void upload(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">Up to {MAX_ROSTER_ROWS} vendors. Review before sending.</p>
    </section>
  );
}
