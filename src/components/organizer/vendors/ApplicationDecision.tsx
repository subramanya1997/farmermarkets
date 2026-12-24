'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, Check, ListOrdered, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, TextArea } from '@/components/vendor/fields';
import { FormAlert, PRIMARY_BUTTON } from '@/components/organizer/auth/FormBits';
import { decideApplicationAction } from '@/app/(app)/dashboard/markets/[slug]/vendors/actions';
import { waitlistApplicationAction } from '@/app/(app)/dashboard/markets/[slug]/season/actions';
import type { ApplicationStatus } from '@/lib/vendorRules';
import { cn } from '@/lib/utils';

const MAX_NOTE = 1000;

const DENY_BUTTON =
  'w-full text-red-700 hover:bg-red-50 hover:text-red-800 sm:w-auto dark:text-red-400 dark:hover:bg-red-950/40';

/**
 * The organizer's call on one application. Pending: approve, put on the
 * wait-list, or deny after a confirm, with an optional note; then on to the
 * next one waiting. Wait-listed: give them the spot, or deny. Approved:
 * remove from the market, after a confirm. Denied or withdrawn: nothing left
 * to do. Every decision emails the vendor; after one,
 * the server's message shows here and the page refreshes in place.
 */
export function ApplicationDecision({
  slug,
  applicationId,
  vendorName,
  status,
  decisionNote,
  requiredNotReady,
  vendorLive,
  canApprove,
  seasonName,
  upcoming = false,
  ended = false,
  waitlistPlace = null,
  categoryFull = false,
}: {
  slug: string;
  applicationId: string;
  vendorName: string;
  status: ApplicationStatus;
  decisionNote: string | null;
  /** Required documents that are missing or not approved yet. */
  requiredNotReady: number;
  /** False while the vendor's profile is not public (held or suspended). */
  vendorLive: boolean;
  /** The organizer may approve a private business even without a public listing. */
  canApprove: boolean;
  seasonName: string;
  /** The season has not started: an approved vendor is not on the public page yet. */
  upcoming?: boolean;
  /** The season is over: decisions are closed. */
  ended?: boolean;
  /** Place in line while wait-listed. */
  waitlistPlace?: number | null;
  /** The category they applied under has reached its limit. */
  categoryFull?: boolean;
}) {
  const router = useRouter();
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [choice, setChoice] = useState<'approve' | 'deny' | 'waitlist' | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [denyOpen, setDenyOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function decide(approve: boolean) {
    setError(null);
    setNotice(null);
    setChoice(approve ? 'approve' : 'deny');
    startTransition(async () => {
      const result = await decideApplicationAction(slug, applicationId, approve, note.trim() || undefined);
      setChoice(null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setConfirmOpen(false);
      setDenyOpen(false);
      setNote('');
      // Deciding a waiting application leads to the next one waiting, so a
      // stack of them clears without going back to the list each time.
      if (status === 'pending' && result.next) {
        router.push(`${result.next}?done=${approve ? 'approved' : 'denied'}`);
        return;
      }
      setNotice(result.message ?? 'Saved.');
      router.refresh();
    });
  }

  /** One tap: not a yes, not a no. The vendor is told their place in line. */
  function waitlist() {
    setError(null);
    setNotice(null);
    setChoice('waitlist');
    startTransition(async () => {
      const result = await waitlistApplicationAction(slug, applicationId, note.trim() || undefined);
      setChoice(null);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setNote('');
      if (result.next) {
        router.push(`${result.next}?done=waitlisted`);
        return;
      }
      setNotice(result.message ?? 'Saved.');
      router.refresh();
    });
  }

  const spinner = (which: 'approve' | 'deny' | 'waitlist') => isPending && choice === which;
  const undecided = !ended && (status === 'pending' || status === 'waitlisted');

  return (
    <section
      aria-labelledby="application-decision-title"
      className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <h2 id="application-decision-title" className="text-base font-semibold tracking-tight">
        Decision
      </h2>

      <div className="mt-2 flex flex-col gap-3">
        {notice ? <FormAlert tone="success">{notice}</FormAlert> : null}

        {ended && (status === 'pending' || status === 'waitlisted') ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{seasonName} has ended.</p>
        ) : null}

        {undecided ? (
          <>
            {status === 'waitlisted' ? (
              <p className="flex items-start gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                <ListOrdered aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-zinc-500" />
                <span>
                  Wait-list #{waitlistPlace ?? 1} · {seasonName}
                </span>
              </p>
            ) : null}
            {decisionNote && status === 'waitlisted' ? <NoteQuote label="Wait-list note" note={decisionNote} /> : null}
            {requiredNotReady > 0 ? (
              <p className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>
                  {requiredNotReady} required {requiredNotReady === 1 ? 'document' : 'documents'} missing or unapproved.
                </span>
              </p>
            ) : null}
            {categoryFull ? (
              <p className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>Category full. Approval exceeds the limit.</span>
              </p>
            ) : null}
            {!canApprove ? (
              <p className="flex items-start gap-2 text-sm text-amber-900 dark:text-amber-200">
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span>This account is unavailable for approval.</span>
              </p>
            ) : !vendorLive ? (
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Approval adds this vendor to your private roster only.</p>
            ) : null}

            <details>
              <summary className="cursor-pointer py-3 text-sm font-medium">
                {note.trim() ? 'Edit email note' : 'Add an email note'}
              </summary>
              <Field label="Note to vendor" optional>
                {(control) => (
                  <TextArea
                    {...control}
                    value={note}
                    maxLength={MAX_NOTE}
                    rows={2}
                    disabled={isPending}
                    onChange={(event) => setNote(event.target.value)}
                  />
                )}
              </Field>
            </details>
            {error && !denyOpen ? <FormAlert>{error}</FormAlert> : null}

            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => decide(true)}
                disabled={isPending || !canApprove}
                className={cn(PRIMARY_BUTTON, 'basis-full')}
              >
                {spinner('approve') ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Check aria-hidden="true" />}
                {status === 'waitlisted' ? 'Give them the spot' : 'Approve vendor'}
              </Button>
              {status === 'pending' ? (
                <Button type="button" variant="outline" onClick={waitlist} disabled={isPending} className="flex-1">
                  {spinner('waitlist') ? <Loader2 aria-hidden="true" className="animate-spin" /> : <ListOrdered aria-hidden="true" />}
                  Wait-list
                </Button>
              ) : null}
              <Dialog
                open={denyOpen}
                onOpenChange={(open) => {
                  if (isPending) return;
                  setDenyOpen(open);
                  if (!open) setError(null);
                }}
              >
                <DialogTrigger asChild>
                  <Button type="button" variant="outline" disabled={isPending} className={cn(DENY_BUTTON, 'w-auto flex-1')}>
                    <X aria-hidden="true" />
                    Deny
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle className="break-words">Deny {vendorName}?</DialogTitle>
                    <DialogDescription>We’ll email the vendor. This is final unless they reapply.</DialogDescription>
                  </DialogHeader>
                  <Field label="Note to the vendor" optional hint="Included in the email.">
                    {(control) => (
                      <TextArea
                        {...control}
                        value={note}
                        maxLength={MAX_NOTE}
                        rows={3}
                        className="min-h-24"
                        disabled={isPending}
                        onChange={(event) => setNote(event.target.value)}
                      />
                    )}
                  </Field>
                  {error ? <FormAlert>{error}</FormAlert> : null}
                  <DialogFooter className="gap-2">
                    <DialogClose asChild>
                      <Button type="button" variant="outline" disabled={isPending} className="w-full sm:w-auto">
                        Cancel
                      </Button>
                    </DialogClose>
                    <Button
                      type="button"
                      onClick={() => decide(false)}
                      disabled={isPending}
                      className="w-full bg-red-700 text-white hover:bg-red-800 sm:w-auto dark:bg-red-700 dark:hover:bg-red-600"
                    >
                      {spinner('deny') ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
                      Deny
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </div>
            <p className="text-xs text-muted-foreground">The vendor receives your decision by email.</p>
          </>
        ) : null}

        {status === 'approved' ? (
          <>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {ended
                ? `Approved for ${seasonName}.`
                : !vendorLive
                  ? `Approved for ${seasonName} · Private roster only`
                  : upcoming
                    ? `Approved. Visible when ${seasonName} starts.`
                    : 'Approved and listed on your market page.'}
            </p>
            {decisionNote ? <NoteQuote label="Your note" note={decisionNote} /> : null}
            <Dialog
              open={confirmOpen}
              onOpenChange={(open) => {
                if (isPending) return;
                setConfirmOpen(open);
                if (!open) setError(null);
              }}
            >
              {ended ? null : (
                <DialogTrigger asChild>
                  <Button type="button" variant="outline" className={DENY_BUTTON}>
                    Remove from this market
                  </Button>
                </DialogTrigger>
              )}
              <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="break-words">Remove {vendorName} from this market?</DialogTitle>
                  <DialogDescription>
                    We’ll email the vendor and remove them from your roster and market page.
                  </DialogDescription>
                </DialogHeader>
                <Field label="Note to the vendor" optional hint="Included in the email.">
                  {(control) => (
                    <TextArea
                      {...control}
                      value={note}
                      maxLength={MAX_NOTE}
                      rows={3}
                      className="min-h-24"
                      disabled={isPending}
                      onChange={(event) => setNote(event.target.value)}
                    />
                  )}
                </Field>
                {error ? <FormAlert>{error}</FormAlert> : null}
                <DialogFooter className="gap-2">
                  <DialogClose asChild>
                    <Button type="button" variant="outline" disabled={isPending} className="w-full sm:w-auto">
                      Cancel
                    </Button>
                  </DialogClose>
                  <Button
                    type="button"
                    onClick={() => decide(false)}
                    disabled={isPending}
                    className="w-full bg-red-700 text-white hover:bg-red-800 sm:w-auto dark:bg-red-700 dark:hover:bg-red-600"
                  >
                    {spinner('deny') ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
                    Remove
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            {/* Errors from the dialog stay inside it; this one is for anything after it closed. */}
            {error && !confirmOpen ? <FormAlert>{error}</FormAlert> : null}
          </>
        ) : null}

        {status === 'denied' ? (
          <>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Application denied.</p>
            {decisionNote ? <NoteQuote label="Note sent to the vendor" note={decisionNote} /> : null}
          </>
        ) : null}

        {status === 'withdrawn' ? (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Withdrawn by the vendor.</p>
        ) : null}
      </div>
    </section>
  );
}

function NoteQuote({ label, note }: { label: string; note: string }) {
  return (
    <div className="border-l-2 border-zinc-200 pl-3 text-sm dark:border-zinc-700">
      <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">{label}</p>
      <p className="mt-1 whitespace-pre-line break-words text-zinc-800 dark:text-zinc-200">{note}</p>
    </div>
  );
}
