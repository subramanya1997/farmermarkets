'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { suggestVendorListingsAction } from '@/app/(app)/vendor/actions';
import type { ListingMatch } from '@/lib/vendorAutofill';
import { Field, TextInput } from './fields';

export function BusinessName({ name, onName, onPick }: {
  name: string;
  onName: (name: string) => void;
  onPick?: (match: ListingMatch) => void;
}) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState<{ query: string; matches: ListingMatch[]; failed?: boolean }>();
  const query = name.trim();
  const searching = open && !!onPick && query.length >= 2;

  useEffect(() => {
    if (!searching) return;
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const matches = await suggestVendorListingsAction(query);
        if (!stale) setResult({ query, matches });
      } catch {
        if (!stale) setResult({ query, matches: [], failed: true });
      }
    }, 250);
    return () => { stale = true; clearTimeout(timer); };
  }, [query, searching]);

  // Closing on blur moves the checkboxes under the pointer before a click can
  // reach them. Wait for the outside click, and close on Tab for keyboard users.
  useEffect(() => {
    if (!open) return;
    function outside(event: MouseEvent) {
      if (event.target !== input.current) close();
    }
    document.addEventListener('click', outside);
    return () => document.removeEventListener('click', outside);
  }, [open]);

  const current = searching && result?.query === query ? result : null;
  const matches = current?.matches ?? [];
  function close() {
    setOpen(false);
    setActive(-1);
  }
  function pick(match: ListingMatch) {
    close();
    onPick?.(match);
  }

  return (
    <Field label="Business name" path="name">
      {(control) => (
        <>
          <TextInput
            {...control}
            ref={input}
            value={name}
            maxLength={120}
            autoComplete={onPick ? 'off' : 'organization'}
            enterKeyHint="next"
            placeholder="Green Gate Farm"
            role={onPick ? 'combobox' : undefined}
            aria-autocomplete={onPick ? 'list' : undefined}
            aria-expanded={onPick ? !!matches.length : undefined}
            aria-controls={matches.length ? listId : undefined}
            aria-activedescendant={matches[active] ? `${listId}-${active}` : undefined}
            onFocus={() => setOpen(true)}
            onChange={(event) => { onName(event.target.value); setOpen(true); setActive(-1); }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Escape' || event.key === 'Tab') close();
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                setOpen(true);
                if (!matches.length) return;
                event.preventDefault();
                const next = event.key === 'ArrowDown' ? (active + 1) % matches.length : active <= 0 ? matches.length - 1 : active - 1;
                setActive(next);
                document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
              }
              if (event.key === 'Enter' && matches[active]) {
                event.preventDefault();
                pick(matches[active]);
              }
            }}
          />
          {searching && (
            <p role="status" className="text-sm text-zinc-600 dark:text-zinc-400">
              {!current ? 'Looking for your business…' : current.failed ? 'Suggestions unavailable. You can still enter your details.'
                : matches.length ? 'Is one of these yours? Select it to fill in your details.' : 'No match found. Continue with this name.'}
            </p>
          )}
          {matches.length > 0 && (
            <ul id={listId} role="listbox" aria-label="Matching businesses" className="divide-y overflow-hidden rounded-lg border">
              {matches.map((match, index) => (
                <li
                  key={match.slug}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={index === active}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => pick(match)}
                  className="flex min-h-14 cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-green-50 aria-selected:bg-green-100 dark:hover:bg-green-950 dark:aria-selected:bg-green-900"
                >
                  <span className="min-w-0 break-words">
                    <span className="block font-medium">{match.profile.name}</span>
                    <span className="text-zinc-600 dark:text-zinc-400">{match.place || match.profile.website || match.profile.items.slice(0, 3).join(', ')}</span>
                  </span>
                  <span className="shrink-0 font-medium text-green-800 dark:text-green-300">Use details</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Field>
  );
}
