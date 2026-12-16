'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BusinessFields } from './BusinessFields';
import type { PRODUCT_CODES } from '@/lib/listingEdits';
import { acceptRosterInviteAction } from '@/app/(auth)/invite/[token]/actions';

type ProductCode = (typeof PRODUCT_CODES)[number];

/**
 * A vendor accepts a market's invitation. Someone new confirms the name and
 * what they sell (filled in from the market's list); someone who already has
 * a vendor page just taps once.
 */
export function AcceptInviteForm({
  token,
  initialName,
  initialProducts,
  existingName,
}: {
  token: string;
  initialName: string;
  initialProducts: ProductCode[];
  /** Set when this account already has a vendor page: nothing to fill in. */
  existingName: string | null;
}) {
  const router = useRouter();
  const [name, setName] = useState(initialName);
  const [products, setProducts] = useState<ProductCode[]>(initialProducts);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function accept() {
    if (pending) return;
    setError(null);
    if (existingName === null) {
      if (name.trim().length < 2) return setError('Enter your business name.');
      if (products.length === 0) return setError('Pick at least one thing you sell.');
    }
    startTransition(async () => {
      try {
        const result = await acceptRosterInviteAction(token, { name: name.trim(), products });
        if (!result.ok) {
          setError(result.error);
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
        <BusinessFields name={name} products={products} onName={setName} onProducts={setProducts} />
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
