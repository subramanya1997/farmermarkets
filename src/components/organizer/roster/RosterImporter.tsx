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
const SAMPLE = 'Business name, Email, Products\nGreen Acres Farm, pat@greenacres.com, Vegetables and eggs';

type Done = { message: string; skipped: { email: string; reason: string }[] };

/**
 * Paste or upload, confirm the columns, send. The browser only prepares the
 * rows; the server validates every one again before it invites anyone.
 */
export function RosterImporter({ slug, marketName, emailsLeftToday }: { slug: string; marketName: string; emailsLeftToday: number }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [table, setTable] = useState<RosterTable | null>(null);
  const [mapping, setMapping] = useState<RosterField[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [sending, startSending] = useTransition();

  const built = useMemo(() => (table ? buildRoster(table, mapping) : null), [table, mapping]);

  function read(source: string) {
    setError(null);
    setDone(null);
    if (source.length > MAX_ROSTER_CHARS) {
      setError('That is a lot of text. Import it in a few smaller pieces.');
      return;
    }
    const parsed = parseTable(source);
    if (parsed.rows.length === 0) {
      setError('Paste at least one vendor, with an email address.');
      return;
    }
    const guess = guessMapping(parsed);
    if (!guess.includes('email')) {
      setError('We could not find a column of email addresses. Each vendor needs one, since that is where the invitation goes.');
    }
    setTable(parsed);
    setMapping(guess);
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_ROSTER_CHARS * 2) {
      setError('That file is too big. Export just the vendor list, or import it in pieces.');
      return;
    }
    const content = await file.text();
    setText(content.slice(0, MAX_ROSTER_CHARS));
    read(content);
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
    if (!built || built.rows.length === 0 || sending) return;
    setError(null);
    startSending(async () => {
      try {
        const result = await importRosterAction(slug, built.rows);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setDone({ message: result.message, skipped: result.skipped });
        setTable(null);
        setText('');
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
    const tooMany = built.rows.length > emailsLeftToday;
    return (
      <section aria-labelledby="roster-confirm" className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <h2 id="roster-confirm" className="text-base font-semibold">
            {built.rows.length === 0 ? 'No vendors to invite yet' : `${built.rows.length} ${built.rows.length === 1 ? 'vendor' : 'vendors'} ready to invite`}
          </h2>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">Check that we read your columns right. Change any that are off.</p>
        </div>

        <ul className="divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {columns.map((column) => (
            <li key={column.index} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{column.header}</p>
                <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{column.sample}</p>
              </div>
              <Select value={mapping[column.index] ?? 'skip'} onValueChange={(value) => setField(column.index, value as RosterField)}>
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

        {built.rows.length > 0 ? (
          <div>
            <h3 className="text-xs font-medium text-zinc-500 dark:text-zinc-400">How the first ones will look</h3>
            <ul className="mt-2 space-y-2">
              {built.rows.slice(0, 3).map((row) => (
                <li key={row.email} className="rounded-lg bg-zinc-50 px-3 py-2 text-sm dark:bg-zinc-800/60">
                  <p className="font-medium break-words">{row.name || 'No name given, they will add it'}</p>
                  <p className="text-xs break-all text-zinc-600 dark:text-zinc-400">{row.email}</p>
                  {row.products.length > 0 ? (
                    <p className="mt-1 flex flex-wrap gap-1">
                      {row.products.map((code) => (
                        <span key={code} className="rounded-full bg-green-100 px-2 py-0.5 text-xs text-green-900 dark:bg-green-900/40 dark:text-green-200">
                          {PRODUCT_LABELS[code]}
                        </span>
                      ))}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
            {built.rows.length > 3 ? <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">And {built.rows.length - 3} more.</p> : null}
          </div>
        ) : null}

        {built.problems.length > 0 || built.overflow > 0 ? (
          <details className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-100">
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

        {tooMany ? (
          <p className="text-sm text-amber-900 dark:text-amber-200">
            You can send {emailsLeftToday} more {emailsLeftToday === 1 ? 'invitation' : 'invitations'} today. Import a smaller piece now and the rest tomorrow.
          </p>
        ) : null}
        {alert}

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button type="button" variant="outline" className="h-11" disabled={sending} onClick={() => setTable(null)}>
            <ArrowLeft aria-hidden="true" />
            Back
          </Button>
          <Button type="button" className={cn(PRIMARY, 'h-11')} disabled={sending || built.rows.length === 0 || tooMany} onClick={send}>
            {sending ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Send aria-hidden="true" />}
            {sending ? 'Sending' : `Send ${built.rows.length} ${built.rows.length === 1 ? 'invitation' : 'invitations'}`}
          </Button>
        </div>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Each vendor gets one email from {marketName} with a personal link. Nothing is set up for them unless they accept.
        </p>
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
      <div>
        <h2 id="roster-paste" className="text-base font-semibold">
          Bring your vendor list
        </h2>
        <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
          Copy the rows from your spreadsheet or from the tool you use now, and paste them here. Any columns, any order: we only need an email for each
          vendor.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="roster-text">Your vendors</Label>
        <Textarea
          id="roster-text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onPaste={(event) => {
            // Pasting is the whole first step: go straight to the confirm screen.
            const pasted = event.clipboardData.getData('text');
            if (pasted.includes('@') && !text.trim()) {
              event.preventDefault();
              setText(pasted.slice(0, MAX_ROSTER_CHARS));
              read(pasted);
            }
          }}
          rows={6}
          spellCheck={false}
          placeholder={SAMPLE}
          className="font-mono text-xs"
        />
      </div>
      {alert}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" className={cn(PRIMARY, 'h-11')} disabled={!text.trim()} onClick={() => read(text)}>
          Continue
        </Button>
        <Button type="button" variant="outline" className="h-11" onClick={() => fileRef.current?.click()}>
          <FileUp aria-hidden="true" />
          Upload a CSV file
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
      <p className="text-xs text-zinc-500 dark:text-zinc-400">Up to {MAX_ROSTER_ROWS} vendors at a time. Have more? Import them in a second go.</p>
    </section>
  );
}
