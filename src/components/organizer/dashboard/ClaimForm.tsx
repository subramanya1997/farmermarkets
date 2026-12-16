'use client';

import { useState, useTransition } from 'react';
import { claimMarketAction } from '@/app/(app)/dashboard/actions';
import { CLAIM_ROLES, CLAIM_ROLE_LABELS, type ClaimRole } from '@/lib/claimRoles';
import { trackEvent } from '@/lib/analytics';
import { authClient } from '@/lib/auth-client';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';
import { Field, FormAlert, NETWORK_MESSAGE, SubmitButton, fieldA11y, useFieldIds } from '@/components/organizer/auth/FormBits';

interface ClaimFormProps {
  marketSlug: string;
  marketId: string;
  askName: boolean;
  previousRole?: ClaimRole;
}

/**
 * One tap and an optional note. Sending it opens the listing editor right
 * away; nothing goes live until the claim is confirmed.
 */
export function ClaimForm({ marketSlug, marketId, askName, previousRole }: ClaimFormProps) {
  const ids = useFieldIds(['role', 'message', 'name'] as const);
  const [name, setName] = useState('');
  const [role, setRole] = useState<ClaimRole | ''>(previousRole ?? '');
  const [message, setMessage] = useState('');
  const [roleError, setRoleError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [navigating, setNavigating] = useState(false);

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending || navigating) return;
    setFormError(null);
    if (!role) {
      setRoleError('Pick your role at the market.');
      document.getElementById(ids.role)?.querySelector('button')?.focus();
      return;
    }

    startTransition(async () => {
      try {
        if (askName && name.trim()) {
          const { error } = await authClient.updateUser({ name: name.trim() });
          if (error) {
            setFormError('Couldn’t save your name. Try again or leave it blank.');
            return;
          }
        }
        const result = await claimMarketAction(marketSlug, { role, message: message.trim() });
        if (result.ok) {
          trackEvent('listing_claim_submitted', { market_id: marketId });
          setNavigating(true);
          // A full load, so the dashboard layout's market list picks up the new claim too.
          // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the shared layout must re-render
          window.location.assign(`/dashboard/markets/${marketSlug}?setup=1`);
          return;
        }
        setFormError(result.error);
      } catch {
        setFormError(NETWORK_MESSAGE);
      }
    });
  };

  const busy = pending || navigating;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {formError ? <FormAlert>{formError}</FormAlert> : null}

      {askName ? (
        <Field id={ids.name} label="Your name" optional>
          <Input
            id={ids.name}
            name="name"
            autoComplete="name"
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="h-11"
          />
        </Field>
      ) : null}
      <Field id={ids.role} label="What’s your role?" error={roleError}>
        <ToggleGroup
          id={ids.role}
          type="single"
          aria-label="Your role"
          variant="outline"
          spacing={2}
          value={role}
          onValueChange={(next) => {
            setRole(next as ClaimRole | '');
            setRoleError(undefined);
          }}
          aria-invalid={roleError ? true : undefined}
          aria-describedby={roleError ? `${ids.role}-error` : undefined}
          className="w-full flex-wrap"
        >
          {CLAIM_ROLES.map((value) => (
            <ToggleGroupItem
              key={value}
              value={value}
              className={cn(
                'h-11 rounded-full bg-white px-4 text-zinc-700 hover:bg-zinc-50 hover:text-zinc-900 dark:bg-zinc-950 dark:text-zinc-300',
                'focus-visible:border-green-700 focus-visible:ring-green-600/40',
                'data-[state=on]:border-green-700 data-[state=on]:bg-green-700 data-[state=on]:text-white data-[state=on]:hover:bg-green-800 dark:data-[state=on]:border-green-600',
              )}
            >
              {CLAIM_ROLE_LABELS[value]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Field>

      <details className="text-sm">
        <summary className="cursor-pointer py-2 font-medium text-green-800 dark:text-green-400">
          Add a verification note (optional)
        </summary>
        <Field id={ids.message} label="How can we verify your role?" hint="A staff page or phone number helps.">
          <Textarea
            {...fieldA11y(ids.message, undefined, 'hint')}
            name="message"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={2}
            maxLength={1000}
            className="min-h-16 text-base sm:text-sm"
          />
        </Field>
      </details>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Edit now. Changes go live once we verify your claim.
      </p>
      <div className="sm:w-fit [&>button]:sm:px-8">
        <SubmitButton pending={busy} label="Claim and edit listing" pendingLabel="Opening your editor..." />
      </div>
    </form>
  );
}
