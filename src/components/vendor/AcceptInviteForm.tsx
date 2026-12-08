'use client';

import { useId, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Check, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PRODUCT_CODES } from '@/lib/listingEdits';
import { PRODUCT_LABELS } from '@/components/admin/format';
import { cn } from '@/lib/utils';
import { acceptRosterInviteAction } from '@/app/(auth)/invite/[token]/actions';

type ProductCode = (typeof PRODUCT_CODES)[number];

/**
 * A vendor accepts a market's invitation. Someone new confirms the name and
 * what they sell (filled in from the market's list); someone who already has
 * a vendor page just taps once.
 */
export function AcceptInviteForm({
  token,
  marketName,
  initialName,
  initialProducts,
  existingName,
}: {
  token: string;
  marketName: string;
  initialName: string;
  initialProducts: ProductCode[];
  /** Set when this account already has a vendor page: nothing to fill in. */
  existingName: string | null;
}) {
  const router = useRouter();
  const nameId = useId();
  const [name, setName] = useState(initialName);
  const [products, setProducts] = useState<ProductCode[]>(initialProducts);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function toggle(code: ProductCode) {
    setProducts((current) => (current.includes(code) ? current.filter((item) => item !== code) : [...current, code]));
  }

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
          You will join as <span className="font-medium">{existingName || 'your vendor page'}</span>, the vendor page you already have.
        </p>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label htmlFor={nameId}>Business name</Label>
            <Input id={nameId} value={name} onChange={(event) => setName(event.target.value)} maxLength={120} autoComplete="organization" className="h-11" />
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">What you sell</legend>
            <div className="flex flex-wrap gap-2">
              {PRODUCT_CODES.map((code) => {
                const on = products.includes(code);
                return (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggle(code)}
                    className={cn(
                      'inline-flex min-h-10 items-center gap-1 rounded-full border px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-green-600',
                      on
                        ? 'border-green-700 bg-green-700 text-white dark:border-green-500 dark:bg-green-600'
                        : 'border-zinc-300 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300',
                    )}
                  >
                    {on ? <Check aria-hidden="true" className="size-3.5" /> : null}
                    {PRODUCT_LABELS[code]}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </>
      )}
      {error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      ) : null}
      <Button type="button" onClick={accept} disabled={pending} className="h-12 w-full bg-green-700 text-white hover:bg-green-800 dark:bg-green-600 dark:hover:bg-green-700">
        {pending ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
        Accept and join {marketName}
      </Button>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {existingName !== null
          ? 'The market confirms you, then you show on its page.'
          : 'This sets up a free page for your business. We check new pages, usually within two business days, then the market confirms you. You can add photos and details any time.'}
      </p>
    </div>
  );
}
