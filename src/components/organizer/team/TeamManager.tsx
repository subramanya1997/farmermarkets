'use client';

import { useId, useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Check, Crown, LoaderCircle, LogOut, MoreHorizontal, Send, UserMinus, UserPlus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { MARKET_ROLES, ROLE_LABELS, ROLE_SUMMARIES, type MarketRole } from '@/lib/marketRoles';
import { cn } from '@/lib/utils';
import {
  changeTeamRoleAction,
  inviteTeammateAction,
  removeTeamMemberAction,
  resendTeamInviteAction,
  revokeTeamInviteAction,
  transferOwnershipAction,
} from '@/app/(app)/dashboard/markets/[slug]/team/actions';
import { RolePill } from './RolePill';

export interface TeamMemberView {
  userId: string;
  name: string;
  email: string;
  role: MarketRole;
  you: boolean;
}

export interface TeamInviteView {
  id: string;
  email: string;
  role: MarketRole;
  sent: string;
  canResend: boolean;
}

type Result = { ok: true; message?: string } | { ok: false; error: string };
type Notice = { tone: 'success' | 'error'; text: string } | null;
type Confirm =
  | { kind: 'remove'; member: TeamMemberView }
  | { kind: 'leave'; member: TeamMemberView }
  | { kind: 'transfer'; member: TeamMemberView }
  | null;

const PRIMARY = 'bg-green-700 text-white hover:bg-green-800 dark:bg-green-600 dark:hover:bg-green-700';

function initials(name: string, email: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? `${words[0][0]}${words[words.length - 1][0]}` : (words[0]?.[0] ?? email[0] ?? '?')).toUpperCase();
}

/**
 * The team page's working part: the people, the invitation form and the open
 * invitations. Owners change things; everyone else sees the list and can
 * leave. The server checks every action again (src/lib/teams.ts).
 */
export function TeamManager({
  slug,
  marketName,
  members,
  invites,
  canManageTeam,
  owners,
}: {
  slug: string;
  marketName: string;
  members: TeamMemberView[];
  invites: TeamInviteView[];
  canManageTeam: boolean;
  owners: number;
}) {
  const router = useRouter();
  const emailId = useId();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<MarketRole>('manager');
  const [notice, setNotice] = useState<Notice>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function run(key: string, task: () => Promise<Result>, after?: (result: Result) => void) {
    if (busy) return;
    setBusy(key);
    setNotice(null);
    startTransition(async () => {
      try {
        const result = await task();
        setNotice(result.ok ? (result.message ? { tone: 'success', text: result.message } : null) : { tone: 'error', text: result.error });
        after?.(result);
        if (result.ok) router.refresh();
      } catch {
        setNotice({ tone: 'error', text: 'That did not go through. Check your connection and try again.' });
      } finally {
        setBusy(null);
      }
    });
  }

  function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = email.trim();
    if (!address) return;
    run('invite', () => inviteTeammateAction(slug, address, role), (result) => result.ok && setEmail(''));
  }

  function confirmed() {
    if (!confirm) return;
    const { kind, member } = confirm;
    const done = (result: Result) => {
      setConfirm(null);
      // Someone who left has no team page any more.
      if (result.ok && kind === 'leave') router.push('/dashboard');
    };
    if (kind === 'transfer') run('confirm', () => transferOwnershipAction(slug, member.userId), done);
    else run('confirm', () => removeTeamMemberAction(slug, member.userId), done);
  }

  const lastOwner = (member: TeamMemberView) => member.role === 'owner' && owners <= 1;

  return (
    <div className="space-y-6">
      {notice ? (
        <p
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'rounded-lg border px-4 py-3 text-sm',
            notice.tone === 'error'
              ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
              : 'border-green-200 bg-green-50 text-green-900 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-200',
          )}
        >
          {notice.text}
        </p>
      ) : null}

      <section aria-labelledby="team-people" className="rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <h2 id="team-people" className="border-b border-zinc-200 px-4 py-3 text-sm font-semibold dark:border-zinc-800">
          People ({members.length})
        </h2>
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {members.map((member) => (
            <li key={member.userId} className="flex items-center gap-3 px-4 py-3">
              <span
                aria-hidden="true"
                className="flex size-9 shrink-0 items-center justify-center rounded-full bg-green-100 text-xs font-semibold text-green-900 dark:bg-green-900/50 dark:text-green-100"
              >
                {initials(member.name, member.email)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm font-medium">
                  <span className="min-w-0 truncate">{member.name || member.email}</span>
                  {member.you ? <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">You</span> : null}
                </p>
                {member.name ? <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{member.email}</p> : null}
              </div>
              <RolePill role={member.role} />
              {member.you ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 shrink-0 sm:size-9"
                  aria-label="Leave this team"
                  title={lastOwner(member) ? 'Make someone else an owner first' : 'Leave this team'}
                  disabled={lastOwner(member)}
                  onClick={() => setConfirm({ kind: 'leave', member })}
                >
                  <LogOut aria-hidden="true" />
                </Button>
              ) : canManageTeam ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 sm:size-9" aria-label={`Change ${member.name || member.email}`}>
                      {busy === member.userId ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <MoreHorizontal aria-hidden="true" />}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-60">
                    <DropdownMenuLabel className="text-xs font-normal text-zinc-500 dark:text-zinc-400">Role</DropdownMenuLabel>
                    {MARKET_ROLES.map((option) => (
                      <DropdownMenuItem
                        key={option}
                        className="min-h-11 sm:min-h-0"
                        disabled={option !== 'owner' && lastOwner(member)}
                        onSelect={() => option !== member.role && run(member.userId, () => changeTeamRoleAction(slug, member.userId, option))}
                      >
                        {ROLE_LABELS[option]}
                        {option === member.role ? <Check aria-label="Current role" className="ml-auto text-green-700 dark:text-green-400" /> : null}
                      </DropdownMenuItem>
                    ))}
                    <DropdownMenuSeparator />
                    {member.role !== 'owner' ? (
                      <DropdownMenuItem className="min-h-11 sm:min-h-0" onSelect={() => setConfirm({ kind: 'transfer', member })}>
                        <Crown />
                        Hand over ownership
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuItem
                      className="min-h-11 text-red-700 focus:text-red-800 sm:min-h-0 dark:text-red-400"
                      disabled={lastOwner(member)}
                      onSelect={() => setConfirm({ kind: 'remove', member })}
                    >
                      <UserMinus />
                      Remove from team
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </li>
          ))}
        </ul>
        {canManageTeam ? null : (
          <p className="border-t border-zinc-200 px-4 py-3 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            Only an owner can add people or change roles.
          </p>
        )}
      </section>

      {canManageTeam ? (
        <section aria-labelledby="team-invite" className="rounded-xl border border-zinc-200 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <h2 id="team-invite" className="text-sm font-semibold">
            Invite someone
          </h2>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">They get an email with a link. No password needed.</p>
          <form onSubmit={invite} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor={emailId}>Their email</Label>
              <Input
                id={emailId}
                type="email"
                inputMode="email"
                autoComplete="off"
                autoCapitalize="none"
                maxLength={254}
                placeholder="name@example.org"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={busy === 'invite'}
                className="h-11"
              />
            </div>
            <RadioGroup value={role} onValueChange={(value) => setRole(value as MarketRole)} aria-label="Role" className="gap-2">
              {MARKET_ROLES.map((option) => (
                <label
                  key={option}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5',
                    role === option ? 'border-green-600 bg-green-50/60 dark:border-green-500 dark:bg-green-950/30' : 'border-zinc-200 dark:border-zinc-800',
                  )}
                >
                  <RadioGroupItem value={option} className="mt-0.5" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{ROLE_LABELS[option]}</span>
                    <span className="block text-xs text-zinc-600 dark:text-zinc-400">{ROLE_SUMMARIES[option]}</span>
                  </span>
                </label>
              ))}
            </RadioGroup>
            <Button type="submit" disabled={busy === 'invite' || !email.trim()} className={cn(PRIMARY, 'h-11 w-full sm:w-auto')}>
              {busy === 'invite' ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <UserPlus aria-hidden="true" />}
              Send invitation
            </Button>
          </form>
        </section>
      ) : null}

      {canManageTeam && invites.length > 0 ? (
        <section aria-labelledby="team-invites" className="rounded-xl border border-zinc-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <h2 id="team-invites" className="border-b border-zinc-200 px-4 py-3 text-sm font-semibold dark:border-zinc-800">
            Waiting for an answer ({invites.length})
          </h2>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {invites.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{item.email}</p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {ROLE_LABELS[item.role]} · sent {item.sent}
                  </p>
                </div>
                <div className="flex gap-2">
                  {item.canResend ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-11 sm:h-8"
                      disabled={busy !== null}
                      onClick={() => run(item.id, () => resendTeamInviteAction(slug, item.id))}
                    >
                      {busy === item.id ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <Send aria-hidden="true" />}
                      Send again
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-11 sm:h-8"
                    disabled={busy !== null}
                    aria-label={`Cancel invitation for ${item.email}`}
                    onClick={() => run(`${item.id}:x`, () => revokeTeamInviteAction(slug, item.id))}
                  >
                    <X aria-hidden="true" />
                    Cancel
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && busy !== 'confirm' && setConfirm(null)}>
        <DialogContent>
          {confirm ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {confirm.kind === 'leave'
                    ? `Leave ${marketName}?`
                    : confirm.kind === 'remove'
                      ? `Remove ${confirm.member.name || confirm.member.email}?`
                      : `Hand ${marketName} to ${confirm.member.name || confirm.member.email}?`}
                </DialogTitle>
                <DialogDescription>
                  {confirm.kind === 'leave'
                    ? 'You will no longer see this market in your dashboard. An owner can invite you back.'
                    : confirm.kind === 'remove'
                      ? 'They lose access to this market right away. You can invite them again later.'
                      : 'They become the owner and you become a manager. Only they can undo this.'}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button type="button" variant="outline" className="h-11 sm:h-9" disabled={busy === 'confirm'} onClick={() => setConfirm(null)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant={confirm.kind === 'transfer' ? 'default' : 'destructive'}
                  className={cn('h-11 sm:h-9', confirm.kind === 'transfer' && PRIMARY)}
                  disabled={busy === 'confirm'}
                  onClick={confirmed}
                >
                  {busy === 'confirm' ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
                  {confirm.kind === 'leave' ? 'Leave' : confirm.kind === 'remove' ? 'Remove' : 'Hand over'}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
