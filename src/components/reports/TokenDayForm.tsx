'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { FormAlert } from '@/components/organizer/auth/FormBits';
import { MoneyInput } from '@/components/sales/MoneyInput';
import { TOKEN_HINTS, TOKEN_KINDS, TOKEN_LABELS, formatMoney, moneyInput, parseMoney, type TokenIssue, type TokenKind, type TokenRedemption } from '@/lib/salesRules';

type Result = { ok: true; message?: string } | { ok: false; error: string };

interface VendorLine {
  key: string;
  vendorId: string | null;
  vendorName: string;
  /** Typed in on this screen, so the name can still be changed. */
  added: boolean;
  amounts: Record<TokenKind, string>;
}

const blank = (): Record<TokenKind, string> => ({ snap: '', match: '', card: '' });

function cents(text: string): number {
  const value = parseMoney(text);
  return typeof value === 'number' ? value : 0;
}

/**
 * One market day of the booth log: what the booth handed out, then what each
 * vendor turned back in. Listed vendors are already on the page; anyone else
 * is added by name. The balance at the bottom updates as you type.
 */
export function TokenDayForm({
  day,
  issues,
  redemptions,
  vendors,
  openingCents,
  save,
  doneHref,
}: {
  day: string;
  issues: TokenIssue[];
  redemptions: TokenRedemption[];
  vendors: { vendorId: string | null; vendorName: string }[];
  openingCents: number;
  save: (input: unknown) => Promise<Result>;
  doneHref: string;
}) {
  const router = useRouter();
  const [issued, setIssued] = useState<Record<TokenKind, string>>(() => {
    const start = blank();
    for (const row of issues) start[row.kind] = moneyInput(row.issuedCents);
    return start;
  });
  const [shoppers, setShoppers] = useState<Record<TokenKind, string>>(() => {
    const start = blank();
    for (const row of issues) start[row.kind] = row.transactions === null ? '' : String(row.transactions);
    return start;
  });
  const [lines, setLines] = useState<VendorLine[]>(() =>
    vendors.map((vendor, index) => {
      const amounts = blank();
      for (const row of redemptions) {
        const same = vendor.vendorId ? row.vendorId === vendor.vendorId : !row.vendorId && row.vendorName.toLowerCase() === vendor.vendorName.toLowerCase();
        if (same) amounts[row.kind] = moneyInput(row.redeemedCents);
      }
      return { key: `v${index}`, vendorId: vendor.vendorId, vendorName: vendor.vendorName, added: false, amounts };
    }),
  );
  const usedCard = issues.some((row) => row.kind === 'card') || redemptions.some((row) => row.kind === 'card');
  const [card, setCard] = useState(usedCard);
  const [result, setResult] = useState<Result | null>(null);
  const [pending, startTransition] = useTransition();
  const kinds = useMemo(() => TOKEN_KINDS.filter((kind) => kind !== 'card' || card), [card]);

  const out = kinds.reduce((sum, kind) => sum + cents(issued[kind]), 0);
  const back = lines.reduce((sum, line) => sum + kinds.reduce((inner, kind) => inner + cents(line.amounts[kind]), 0), 0);

  function setAmount(key: string, kind: TokenKind, value: string) {
    setResult(null);
    setLines((current) => current.map((line) => (line.key === key ? { ...line, amounts: { ...line.amounts, [kind]: value } } : line)));
  }

  function submit() {
    setResult(null);
    startTransition(async () => {
      try {
        const outcome = await save({
          day,
          issued: Object.fromEntries(kinds.map((kind) => [kind, { amount: issued[kind], transactions: shoppers[kind] }])),
          redeemed: lines.map((line) => ({
            vendorId: line.vendorId,
            vendorName: line.vendorName,
            ...Object.fromEntries(kinds.map((kind) => [kind, line.amounts[kind]])),
          })),
        });
        setResult(outcome);
        if (outcome.ok) router.refresh();
      } catch {
        setResult({ ok: false, error: 'That did not go through. Check your connection and try again.' });
      }
    });
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex flex-col gap-5"
    >
      <section aria-labelledby="handed-out" className="flex flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <h2 id="handed-out" className="text-base font-semibold tracking-tight">
            Handed out at your booth
          </h2>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">Dollar value of the tokens you gave shoppers this day.</p>
        </div>
        {kinds.map((kind) => (
          <div key={kind} className={kind === 'snap' ? 'grid grid-cols-[minmax(0,1fr)_6.5rem] items-end gap-3' : 'grid grid-cols-1 items-end gap-3'}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`issued-${kind}`}>{TOKEN_LABELS[kind]}</Label>
              <MoneyInput
                id={`issued-${kind}`}
                value={issued[kind]}
                onChange={(event) => {
                  setResult(null);
                  setIssued((current) => ({ ...current, [kind]: event.target.value }));
                }}
                aria-describedby={`issued-${kind}-hint`}
              />
            </div>
            {kind === 'snap' ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`shoppers-${kind}`}>Shoppers</Label>
              <Input
                id={`shoppers-${kind}`}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                value={shoppers[kind]}
                onChange={(event) => {
                  setResult(null);
                  setShoppers((current) => ({ ...current, [kind]: event.target.value.replace(/\D/g, '') }));
                }}
                className="h-12 text-base tabular-nums md:text-base"
              />
            </div>
            ) : null}
            <p id={`issued-${kind}-hint`} className="col-span-full -mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              {TOKEN_HINTS[kind]}
            </p>
          </div>
        ))}
        <Label htmlFor="track-card" className="flex min-h-11 cursor-pointer items-center gap-3 font-normal">
          <Checkbox id="track-card" checked={card} onCheckedChange={(on) => setCard(on === true)} />
          <span className="text-sm text-zinc-800 dark:text-zinc-200">We also sell tokens for debit and credit cards</span>
        </Label>
      </section>

      <section aria-labelledby="turned-in" className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 shadow-xs sm:p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <div>
          <h2 id="turned-in" className="text-base font-semibold tracking-tight">
            Turned in by vendors
          </h2>
          <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">What each vendor gave back at the end of the day. Leave blank for none.</p>
        </div>
        {lines.length === 0 ? <p className="text-sm text-zinc-600 dark:text-zinc-400">No vendors are listed yet. Add them by name below.</p> : null}
        <ul className="flex flex-col divide-y divide-zinc-100 dark:divide-zinc-800">
          {lines.map((line) => (
            <li key={line.key} className="flex flex-col gap-2 py-3 first:pt-0">
              {line.added ? (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${line.key}-name`}>Vendor name</Label>
                  <Input
                    id={`${line.key}-name`}
                    value={line.vendorName}
                    maxLength={120}
                    autoComplete="off"
                    onChange={(event) => setLines((current) => current.map((row) => (row.key === line.key ? { ...row, vendorName: event.target.value } : row)))}
                    className="h-12 text-base md:text-base"
                  />
                </div>
              ) : (
                <p className="text-sm font-medium break-words text-zinc-900 dark:text-zinc-100">{line.vendorName}</p>
              )}
              <div className={card ? 'grid grid-cols-3 gap-2' : 'grid grid-cols-2 gap-2'}>
                {kinds.map((kind) => (
                  <div key={kind} className="flex min-w-0 flex-col gap-1">
                    <Label htmlFor={`${line.key}-${kind}`} className="truncate text-xs font-normal text-zinc-600 dark:text-zinc-400">
                      {kind === 'match' ? 'Matching' : kind === 'card' ? 'Card' : 'SNAP/EBT'}
                      <span className="sr-only"> turned in by {line.vendorName || 'this vendor'}</span>
                    </Label>
                    <MoneyInput id={`${line.key}-${kind}`} value={line.amounts[kind]} onChange={(event) => setAmount(line.key, kind, event.target.value)} />
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full sm:w-fit"
          onClick={() => setLines((current) => [...current, { key: `n${current.length}-${Date.now()}`, vendorId: null, vendorName: '', added: true, amounts: blank() }])}
        >
          <Plus aria-hidden="true" />
          Add a vendor by name
        </Button>
      </section>

      <dl className="grid grid-cols-3 gap-2 rounded-xl bg-zinc-50 p-3 text-center dark:bg-zinc-800/50" aria-live="polite">
        {[
          ['Handed out', formatMoney(out)],
          ['Turned in', formatMoney(back)],
          ['Still out after', formatMoney(openingCents + out - back)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-zinc-600 dark:text-zinc-400">{label}</dt>
            <dd className="text-base font-semibold text-zinc-900 tabular-nums dark:text-zinc-50">{value}</dd>
          </div>
        ))}
      </dl>
      {openingCents ? <p className="-mt-3 text-xs text-zinc-500 dark:text-zinc-400">{formatMoney(openingCents)} was still out with shoppers before this day.</p> : null}

      {result ? (
        <FormAlert tone={result.ok ? 'success' : 'error'}>
          {result.ok ? (
            <>
              {result.message ?? 'Saved.'}{' '}
              <a href={doneHref} className="font-medium underline underline-offset-2">
                Back to the SNAP report
              </a>
            </>
          ) : (
            result.error
          )}
        </FormAlert>
      ) : null}

      <Button type="submit" disabled={pending} className="h-12 w-full bg-green-700 px-6 text-base text-white hover:bg-green-800 sm:w-fit dark:bg-green-700 dark:hover:bg-green-600">
        {pending ? <Loader2 aria-hidden="true" className="size-4 animate-spin" /> : null}
        Save this day
      </Button>
    </form>
  );
}
