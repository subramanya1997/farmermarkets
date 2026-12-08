'use client';

import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ListOrdered, LoaderCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatDay } from '@/components/compliance/bits';
import { adminDecideApplicationAction, adminDecideDocumentAction } from '@/app/(app)/admin/vendors/actions';
import { adminWaitlistApplicationAction } from '@/app/(app)/admin/vendors/seasonActions';
import { Field, FieldErrorsContext, TextInput } from '@/components/vendor/fields';
import { StatusPill, TimeAgo } from './bits';

export interface AdminApplicationProps {
  id: string;
  market: { slug: string; name: string; place: string } | null;
  status: 'pending' | 'approved' | 'denied' | 'withdrawn' | 'waitlisted';
  /** The season applied for, and whether it has ended (then nothing can be decided). */
  season: { name: string; status: 'upcoming' | 'current' | 'past' } | null;
  /** The product category applied under, already worded. */
  category: string;
  /** Place in line while wait-listed. */
  waitlistPlace: number | null;
  /** The season's questions with the vendor's answers as text ('' when left empty). */
  answers: { id: string; label: string; required: boolean; text: string }[];
  decider: 'organizer' | 'admin';
  waitingOnProfile: boolean;
  days: string;
  stallNote: string | null;
  message: string | null;
  decisionNote: string | null;
  createdAt: string;
  checklist: {
    key: string;
    label: string;
    required: boolean;
    submission: { id: string; documentId: string; documentLabel: string; status: 'pending' | 'approved' | 'rejected'; note: string | null; expiresOn?: string | null; expired?: boolean } | null;
  }[];
}

function Notice({ ok, children }: { ok: boolean; children: string }) {
  return (
    <p
      role={ok ? 'status' : 'alert'}
      className={
        ok
          ? 'text-sm text-green-700 dark:text-green-400'
          : 'text-sm text-red-700 dark:text-red-400'
      }
    >
      {children}
    </p>
  );
}

function AppStatus({ status }: { status: AdminApplicationProps['status'] }) {
  if (status === 'withdrawn' || status === 'waitlisted') {
    return (
      <span className="inline-flex items-center rounded-md border border-zinc-300 bg-zinc-50 px-1.5 py-0.5 text-xs font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
        {status === 'withdrawn' ? 'Withdrawn' : 'Wait-listed'}
      </span>
    );
  }
  return <StatusPill status={status === 'denied' ? 'rejected' : status} />;
}

/** One application with its checklist, and the admin's controls for it. */
export function VendorApplicationAdmin({ vendorId, application }: { vendorId: string; application: AdminApplicationProps }) {
  const router = useRouter();
  const [note, setNote] = useState('');
  const [docDenying, setDocDenying] = useState<string | null>(null);
  const [docNote, setDocNote] = useState('');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  /** A missing note, shown under the field it belongs to. */
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const noteRef = useRef<HTMLInputElement>(null);
  const docNoteRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function decideApplication(approve: boolean, key: string) {
    setNotice(null);
    setFieldErrors({});
    // Denying or removing tells the vendor bad news, so it needs a reason, as every other deny does.
    if (!approve && !note.trim()) {
      setFieldErrors({ note: 'Add a short note so the vendor knows why.' });
      noteRef.current?.focus();
      return;
    }
    setBusy(key);
    startTransition(async () => {
      const result = await adminDecideApplicationAction(vendorId, application.id, approve, note.trim() || undefined);
      setBusy(null);
      if (!result.ok) {
        setNotice({ ok: false, text: result.error });
        return;
      }
      setNote('');
      setNotice({ ok: true, text: result.message ?? 'Done.' });
      router.refresh();
    });
  }

  /** Not a yes, not a no: the end of the market's wait-list. The note is optional, as it is good news of a kind. */
  function waitlist() {
    setNotice(null);
    setFieldErrors({});
    setBusy('waitlist');
    startTransition(async () => {
      const result = await adminWaitlistApplicationAction(vendorId, application.id, note.trim() || undefined);
      setBusy(null);
      if (!result.ok) {
        setNotice({ ok: false, text: result.error });
        return;
      }
      setNote('');
      setNotice({ ok: true, text: result.message ?? 'Done.' });
      router.refresh();
    });
  }

  function decideDocument(submissionId: string, approve: boolean) {
    setNotice(null);
    setFieldErrors({});
    if (!approve && !docNote.trim()) {
      setFieldErrors({ docNote: 'Add a note so the vendor knows why.' });
      docNoteRef.current?.focus();
      return;
    }
    setBusy(submissionId);
    startTransition(async () => {
      const result = await adminDecideDocumentAction(vendorId, submissionId, approve, approve ? undefined : docNote.trim());
      setBusy(null);
      if (!result.ok) {
        setNotice({ ok: false, text: result.error });
        return;
      }
      setDocDenying(null);
      setDocNote('');
      setNotice({ ok: true, text: result.message ?? 'Done.' });
      router.refresh();
    });
  }

  const { market } = application;
  const ended = application.season?.status === 'past';
  const undecided = !ended && (application.status === 'pending' || application.status === 'waitlisted');
  return (
    <article id={`app-${application.id}`} className="scroll-mt-4 space-y-3 px-4 py-4 text-sm target:bg-amber-50/60 dark:target:bg-amber-950/20">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {market ? (
          <Link href={`/markets/${market.slug}`} className="font-medium break-words text-green-700 hover:underline dark:text-green-400">
            {market.name}
          </Link>
        ) : (
          <span className="font-medium">Unknown market</span>
        )}
        <AppStatus status={application.status} />
        <TimeAgo date={application.createdAt} className="text-xs text-zinc-500 dark:text-zinc-400" />
      </div>
      {market?.place ? <p className="-mt-2 text-xs text-zinc-500 dark:text-zinc-400">{market.place}</p> : null}

      <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[8rem_1fr]">
        <dt className="text-zinc-500 dark:text-zinc-400">Decided by</dt>
        <dd>{application.decider === 'admin' ? 'You (the market has no organizer on the site)' : 'The market’s organizer'}</dd>
        {application.waitingOnProfile ? (
          <>
            <dt className="text-zinc-500 dark:text-zinc-400">Held back</dt>
            <dd>Waiting for the vendor’s profile to be approved first.</dd>
          </>
        ) : null}
        {application.season ? (
          <>
            <dt className="text-zinc-500 dark:text-zinc-400">Season</dt>
            <dd className="break-words">
              {application.season.name}
              {application.season.status === 'upcoming' ? ' (next season, not on the public page yet)' : ended ? ' (ended)' : ''}
            </dd>
          </>
        ) : null}
        {application.status === 'waitlisted' && !ended ? (
          <>
            <dt className="text-zinc-500 dark:text-zinc-400">Wait-list</dt>
            <dd>Number {application.waitlistPlace ?? 1} in line</dd>
          </>
        ) : null}
        <dt className="text-zinc-500 dark:text-zinc-400">Applying as</dt>
        <dd className="break-words">{application.category || <span className="text-zinc-400 dark:text-zinc-600">No category picked</span>}</dd>
        <dt className="text-zinc-500 dark:text-zinc-400">Days</dt>
        <dd>{application.days || <span className="text-zinc-400 dark:text-zinc-600">Not given</span>}</dd>
        <dt className="text-zinc-500 dark:text-zinc-400">Stall note</dt>
        <dd className="break-words">{application.stallNote || <span className="text-zinc-400 dark:text-zinc-600">None</span>}</dd>
        <dt className="text-zinc-500 dark:text-zinc-400">Vendor’s message</dt>
        <dd className="break-words whitespace-pre-line">{application.message || <span className="text-zinc-400 dark:text-zinc-600">None</span>}</dd>
        {application.decisionNote ? (
          <>
            <dt className="text-zinc-500 dark:text-zinc-400">Decision note</dt>
            <dd className="break-words whitespace-pre-line">{application.decisionNote}</dd>
          </>
        ) : null}
      </dl>

      {application.answers.length > 0 ? (
        <div>
          <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">Answers to the market’s questions</h3>
          <dl className="divide-y border-y">
            {application.answers.map((answer) => (
              <div key={answer.id} className="grid gap-0.5 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-4">
                <dt className="break-words text-zinc-500 dark:text-zinc-400">{answer.label}</dt>
                <dd className="break-words whitespace-pre-line">
                  {answer.text || <span className="text-zinc-400 dark:text-zinc-600">Not answered{answer.required ? ' (required)' : ''}</span>}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}

      <div>
        <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase dark:text-zinc-400">Documents asked for</h3>
        {application.checklist.length === 0 ? (
          <p className="text-zinc-500 dark:text-zinc-400">This market asks for no documents.</p>
        ) : (
          <ul className="divide-y border-y">
            {application.checklist.map((line) => {
              const submission = line.submission;
              const denying = submission !== null && docDenying === submission.id;
              return (
                <li key={line.key} className="space-y-2 py-2.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium break-words">{line.label}</span>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">{line.required ? 'Required' : 'Optional'}</span>
                  </div>
                  {submission ? (
                    <>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="break-words">{submission.documentLabel}</span>
                        {/* A plain link: the file downloads, it is not a page. */}
                        <a
                          href={`/api/vendor/documents/${submission.documentId}`}
                          className="inline-flex min-h-11 items-center text-green-700 underline-offset-2 hover:underline sm:min-h-0 dark:text-green-400"
                        >
                          Open
                        </a>
                        <StatusPill status={submission.status} />
                      </div>
                      {submission.expiresOn ? (
                        <p className={submission.expired ? 'text-xs font-medium text-red-700 dark:text-red-400' : 'text-xs text-zinc-600 dark:text-zinc-400'}>
                          {submission.expired ? 'Expired' : 'Good through'} {formatDay(submission.expiresOn)}
                        </p>
                      ) : null}
                      {submission.note ? <p className="text-xs break-words whitespace-pre-line text-zinc-600 dark:text-zinc-400">Note: {submission.note}</p> : null}
                      {denying ? (
                        <div className="space-y-2">
                          <FieldErrorsContext.Provider value={fieldErrors}>
                            <Field label="Why is it denied?" hint="Sent to the vendor." path="docNote">
                              {(control) => (
                                <TextInput
                                  {...control}
                                  ref={docNoteRef}
                                  maxLength={500}
                                  value={docNote}
                                  onChange={(event) => setDocNote(event.target.value)}
                                  disabled={isPending}
                                />
                              )}
                            </Field>
                          </FieldErrorsContext.Provider>
                          <div className="flex flex-wrap gap-2">
                            <Button type="button" variant="destructive" onClick={() => decideDocument(submission.id, false)} disabled={isPending} className="h-11 sm:h-8">
                              {busy === submission.id ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <X aria-hidden="true" />}
                              Deny document
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                setDocDenying(null);
                                setDocNote('');
                                setFieldErrors({});
                              }}
                              disabled={isPending}
                              className="h-11 sm:h-8"
                            >
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {submission.status !== 'approved' ? (
                            <Button type="button" size="sm" onClick={() => decideDocument(submission.id, true)} disabled={isPending} className="h-11 sm:h-8">
                              {busy === submission.id ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
                              Approve
                            </Button>
                          ) : null}
                          {submission.status !== 'rejected' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setDocDenying(submission.id);
                                setDocNote('');
                                setNotice(null);
                                setFieldErrors({});
                              }}
                              disabled={isPending}
                              className="h-11 text-red-700 sm:h-8 dark:text-red-400"
                            >
                              <X aria-hidden="true" />
                              Deny
                            </Button>
                          ) : null}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="text-zinc-500 dark:text-zinc-400">Nothing attached yet.</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {undecided ? (
        <div className="space-y-2 pt-1">
          {application.decider === 'organizer' ? (
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              This market’s organizer normally decides this. You can override their decision.
            </p>
          ) : null}
          <FieldErrorsContext.Provider value={fieldErrors}>
            <Field label="Note to the vendor" path="note" hint="Emailed with your decision. Needed when denying.">
              {(control) => (
                <TextInput {...control} ref={noteRef} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} disabled={isPending} />
              )}
            </Field>
          </FieldErrorsContext.Provider>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={() => decideApplication(true, 'approve')} disabled={isPending} className="h-11 sm:h-9">
              {busy === 'approve' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
              {application.status === 'waitlisted' ? 'Give them the spot' : 'Approve'}
            </Button>
            {application.status === 'pending' ? (
              <Button type="button" variant="outline" onClick={waitlist} disabled={isPending} className="h-11 sm:h-9">
                {busy === 'waitlist' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <ListOrdered aria-hidden="true" />}
                Wait-list
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() => decideApplication(false, 'deny')}
              disabled={isPending}
              className="h-11 text-red-700 sm:h-9 dark:text-red-400"
            >
              {busy === 'deny' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <X aria-hidden="true" />}
              Deny
            </Button>
          </div>
        </div>
      ) : null}

      {application.status === 'approved' && !ended ? (
        <div className="space-y-2">
          <FieldErrorsContext.Provider value={fieldErrors}>
            <Field label="Note to the vendor" path="note" hint="Emailed to the vendor. Needed to remove them.">
              {(control) => (
                <TextInput {...control} ref={noteRef} maxLength={1000} value={note} onChange={(event) => setNote(event.target.value)} disabled={isPending} />
              )}
            </Field>
          </FieldErrorsContext.Provider>
          <Button
            type="button"
            variant="outline"
            onClick={() => decideApplication(false, 'remove')}
            disabled={isPending}
            className="h-11 text-red-700 sm:h-9 dark:text-red-400"
          >
            {busy === 'remove' ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : <X aria-hidden="true" />}
            Remove from this market
          </Button>
        </div>
      ) : null}

      {notice ? <Notice ok={notice.ok}>{notice.text}</Notice> : null}
    </article>
  );
}
