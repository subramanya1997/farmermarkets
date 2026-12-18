'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BusinessFields, startFieldIssues, useBusinessFields } from './BusinessFields';
import type { VendorProfile } from '@/lib/vendorProfile';
import { FieldErrorsContext } from './fields';
import { focusFirstInvalid, toErrorMap } from './StickyBar';
import { acceptRosterInviteAction } from '@/app/(auth)/invite/[token]/actions';

/**
 * A vendor accepts a market's invitation. Someone new confirms the name and
 * what they sell (filled in from the market's list); someone who already has
 * a vendor page just taps once.
 */
export function AcceptInviteForm({
  token,
  initial,
  existingName,
}: {
  token: string;
  initial: VendorProfile;
  /** Set when this account already has a vendor page: nothing to fill in. */
  existingName: string | null;
}) {
  const router = useRouter();
  const business = useBusinessFields(initial);
  const { name, products } = business;
  const fields = useRef<HTMLDivElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function accept() {
    if (pending) return;
    setError(null);
    setErrors({});
    if (existingName === null) {
      if (name.trim().length < 2) return setError('Enter your business name.');
      if (products.length === 0) return setError('Pick at least one thing you sell.');
      const issues = startFieldIssues({ name, products, location: business.location, claim: business.claim, markets: [] });
      if (issues.length) {
        setErrors(toErrorMap(issues));
        focusFirstInvalid(fields.current);
        return setError('Check the highlighted details.');
      }
    }
    startTransition(async () => {
      try {
        const result = await acceptRosterInviteAction(token, { name: name.trim(), products, location: business.location, claim: business.claim });
        if (!result.ok) {
          setError(result.fieldErrors?.[0]?.message ?? result.error);
          return;
        }
        setDone(result.message);
        router.push(result.next);
        router.refresh();
      } catch {
        setError('That did not go through. Check your connection and try again.');
      }
    });
  }

  if (done) {
    return (
      <p role="status" className="flex items-start gap-2 text-sm text-green-800 dark:text-green-300">
        <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {done}
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {existingName !== null ? (
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          Join as <span className="font-medium">{existingName || 'your vendor page'}</span>.
        </p>
      ) : (
        <FieldErrorsContext.Provider value={errors}>
          <div ref={fields} className="space-y-4">
            <BusinessFields {...business} />
          </div>
        </FieldErrorsContext.Provider>
      )}
      {error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : null}
      <Button
        type="button"
        onClick={accept}
        disabled={pending}
        className="h-12 w-full bg-green-700 text-white hover:bg-green-800 dark:bg-green-600 dark:hover:bg-green-700"
      >
        {pending ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
        Accept invitation
      </Button>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {existingName !== null
          ? 'The market confirms you, then you show on its page.'
          : 'We review your free business page before the market confirms you.'}
      </p>
    </div>
  );
}
