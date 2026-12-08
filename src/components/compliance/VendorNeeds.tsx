'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, CalendarClock, CheckCircle2, FileUp, Loader2, MapPin, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fulfillNeedAction } from '@/app/(app)/vendor/documents/actions';
import { DocumentUpload } from '@/components/vendor/DocumentUpload';
import { ExpiryPicker } from '@/components/vendor/ExpiryPicker';
import { NoteFrom, Pill, place } from '@/components/vendor/bits';
import type { NeedDocument, VendorNeedItem, VendorNeedMarket, VendorNeeds as Needs } from '@/lib/compliance';
import { cn } from '@/lib/utils';
import { ReplaceDocumentDialog } from './ReplaceDocument';
import { formatDay } from './bits';

interface UploadLimits {
  enabled: boolean;
  maxBytes: number;
  contentTypes: string[];
}

const GREEN = 'h-11 w-full bg-green-700 text-white hover:bg-green-800 sm:h-9 sm:w-auto dark:bg-green-700 dark:hover:bg-green-600';

function statePill(item: VendorNeedItem) {
  switch (item.state) {
    case 'expired':
      return (
        <Pill tone="red" icon={<AlertCircle />}>
          Expired {item.document?.expiresOn ? formatDay(item.document.expiresOn) : ''}
        </Pill>
      );
    case 'expiring':
      return (
        <Pill tone="amber" icon={<CalendarClock />}>
          Expires {item.document?.expiresOn ? formatDay(item.document.expiresOn) : 'soon'}
        </Pill>
      );
    case 'sent_back':
      return <Pill tone="red" icon={<AlertCircle />}>Needs a new one</Pill>;
    case 'asked':
      return <Pill tone="amber" icon={<RefreshCw />}>New copy asked for</Pill>;
    case 'needs_date':
      return <Pill tone="amber" icon={<CalendarClock />}>Needs a date</Pill>;
    default:
      return <Pill tone="amber" icon={<FileUp />}>Not sent yet</Pill>;
  }
}

/**
 * What each market still needs from the vendor, by what they sell. Every
 * line has its one next step right there: use a document already in the
 * locker, upload one, add a date, or replace an expired copy.
 */
export function VendorNeeds({ needs, limits }: { needs: Needs; limits: UploadLimits }) {
  const owing = needs.markets.filter((market) => market.items.length > 0);
  const settled = needs.markets.filter((market) => market.items.length === 0);
  if (needs.markets.length === 0) return null;

  return (
    <section aria-labelledby="needs" className="space-y-3">
      <h2 id="needs" className="text-lg font-semibold tracking-tight">
        What your markets still need
      </h2>
      {owing.length === 0 ? (
        <p className="flex items-start gap-2 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-950 dark:border-green-900/60 dark:bg-green-950/30 dark:text-green-100">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-green-700 dark:text-green-400" />
          Nothing. Every market has what it asked for.
        </p>
      ) : (
        <ul className="space-y-4">
          {owing.map((market) => (
            <li key={market.applicationId}>
              <MarketNeeds market={market} limits={limits} />
            </li>
          ))}
        </ul>
      )}
      {settled.length > 0 && owing.length > 0 ? (
        <p className="px-1 text-sm text-zinc-600 dark:text-zinc-400">
          Up to date at {settled.map((market) => market.market.name).join(', ')}.
        </p>
      ) : null}
    </section>
  );
}

function MarketNeeds({ market, limits }: { market: VendorNeedMarket; limits: UploadLimits }) {
  const where = place(market.market);
  const rest = [market.waiting ? `${market.waiting} waiting for the market` : null, market.good ? `${market.good} good` : null].filter(Boolean).join(', ');
  return (
    <article className="overflow-hidden rounded-xl border border-amber-300 bg-white shadow-xs dark:border-amber-800 dark:bg-zinc-900">
      <header className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h3 className="text-base font-semibold break-words">{market.market.name}</h3>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-zinc-500 dark:text-zinc-400">
          {where ? (
            <span className="inline-flex items-center gap-1">
              <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
              {where}
            </span>
          ) : null}
          {rest ? <span>{rest}</span> : null}
        </p>
      </header>
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {market.items.map((item) => (
          <NeedRow key={item.key} slug={market.market.slug} item={item} limits={limits} />
        ))}
      </ul>
    </article>
  );
}

function documentLine(document: NeedDocument): string {
  return document.expiresOn ? `${document.label}, good through ${formatDay(document.expiresOn)}` : document.label;
}

function NeedRow({ slug, item, limits }: { slug: string; item: VendorNeedItem; limits: UploadLimits }) {
  const router = useRouter();
  const [expires, setExpires] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [sending, startSending] = useTransition();
  const hasDocument = item.document !== null;
  // A new copy goes over the old one, so every market that has it is covered at once.
  const replace = hasDocument && (item.state === 'expired' || item.state === 'expiring' || item.state === 'asked' || item.state === 'sent_back');
  const waitingOnDate = item.needsExpiry && !expires;

  function send(documentId: string, date?: string) {
    setResult(null);
    startSending(async () => {
      try {
        const response = await fulfillNeedAction(slug, item.key, documentId, date);
        setResult({ ok: response.ok, text: response.ok ? (response.message ?? 'Sent.') : response.error });
        if (response.ok) router.refresh();
      } catch {
        setResult({ ok: false, text: 'That did not go through. Check your connection and try again.' });
      }
    });
  }

  return (
    <li className="flex flex-col gap-3 px-4 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
        <p className="min-w-0 font-medium break-words text-zinc-900 dark:text-zinc-50">{item.label}</p>
        {statePill(item)}
      </div>
      {item.description ? <p className="-mt-2 text-sm break-words text-zinc-600 dark:text-zinc-400">{item.description}</p> : null}
      {item.note ? <NoteFrom who="Note from the market">{item.note}</NoteFrom> : null}
      {hasDocument && item.document ? <p className="text-sm break-words text-zinc-600 dark:text-zinc-400">You sent: {documentLine(item.document)}</p> : null}

      {replace && item.document ? (
        limits.enabled ? (
          <Button type="button" onClick={() => setReplacing(true)} className={GREEN}>
            <RefreshCw aria-hidden="true" />
            Replace with a new copy
          </Button>
        ) : (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">Document uploads are not available yet. We will let you know when you can replace it here.</p>
        )
      ) : item.state === 'needs_date' && item.document ? (
        <div className="flex flex-col gap-3">
          <ExpiryPicker value={expires} onChange={setExpires} required />
          <Button type="button" disabled={!expires || sending} onClick={() => send(item.document!.id, expires)} className={GREEN}>
            {sending ? <Loader2 aria-hidden="true" className="animate-spin" /> : null}
            Save the date
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {item.suggestions.map((document) => {
            const blocked = item.needsExpiry && !document.expiresOn;
            return (
              <Button
                key={document.id}
                type="button"
                variant="outline"
                disabled={sending || blocked}
                onClick={() => send(document.id)}
                className="h-auto min-h-11 w-full justify-start py-2 text-left whitespace-normal"
              >
                {sending ? <Loader2 aria-hidden="true" className="animate-spin" /> : <CheckCircle2 aria-hidden="true" className="text-green-700 dark:text-green-400" />}
                <span className="min-w-0 break-words">
                  Use your {documentLine(document)}
                  {blocked ? ' (add its expiry date in your documents first)' : ''}
                </span>
              </Button>
            );
          })}
          {limits.enabled ? (
            <div className={cn('flex flex-col gap-3', item.suggestions.length > 0 && 'border-t border-zinc-200 pt-3 dark:border-zinc-800')}>
              {item.needsExpiry ? <ExpiryPicker value={expires} onChange={setExpires} required /> : null}
              <DocumentUpload
                compact
                defaultLabel={item.label}
                maxBytes={limits.maxBytes}
                contentTypes={limits.contentTypes}
                disabled={waitingOnDate || sending}
                buttonLabel={waitingOnDate ? 'Pick the date first' : item.suggestions.length > 0 ? 'Upload a different file' : 'Upload it'}
                onUploaded={(document) => send(document.id, expires || undefined)}
              />
            </div>
          ) : item.suggestions.length === 0 ? (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">Document uploads are not available yet. We will let you know when you can add it here.</p>
          ) : null}
        </div>
      )}

      {result ? (
        <p role="status" className={cn('text-sm font-medium', result.ok ? 'text-green-800 dark:text-green-300' : 'text-red-700 dark:text-red-400')}>
          {result.text}
        </p>
      ) : null}
      {replacing && item.document ? (
        <ReplaceDocumentDialog
          document={item.document}
          needsExpiry={item.needsExpiry || Boolean(item.document.expiresOn)}
          maxBytes={limits.maxBytes}
          contentTypes={limits.contentTypes}
          onClose={() => {
            setReplacing(false);
            router.refresh();
          }}
        />
      ) : null}
    </li>
  );
}
