'use client';

import Link from 'next/link';
import { useState, type ComponentProps } from 'react';

/**
 * A link whose page is fetched when the reader reaches for it (a mouse over
 * it, or keyboard focus) instead of when it scrolls into view.
 *
 * For the long directories: fifty states, a few hundred cities. Fetching
 * each one as it appeared spent a megabyte of a phone's data on pages nobody
 * had asked for, and the one link a reader did tap waited behind the rest.
 *
 * A finger is left out on purpose, and so is the focus a press gives a link.
 * Both arrive with the press itself, too late for a head start, and the page
 * would then be fetched twice at once: by this, and by the navigation.
 */
export function IntentLink({ onPointerEnter, onFocus, ...props }: Omit<ComponentProps<typeof Link>, 'prefetch'>) {
  const [wanted, setWanted] = useState(false);
  return (
    <Link
      {...props}
      prefetch={wanted ? null : false}
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') setWanted(true);
        onPointerEnter?.(event);
      }}
      onFocus={(event) => {
        // Reached with the keyboard. A press focuses the link too, and that
        // press is already on its way to the page.
        if (event.currentTarget.matches(':focus-visible')) setWanted(true);
        onFocus?.(event);
      }}
    />
  );
}
