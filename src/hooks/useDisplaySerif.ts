'use client';

import { useEffect, useState } from 'react';

let loaded: string | null = null;

/**
 * The display serif's class name for a heading that is not on screen when
 * the page opens (see src/lib/fonts.ts). Empty until the font's stylesheet
 * has been fetched, which starts once `wanted` is true; the heading shows in
 * the body font for that moment. One fetch per visit.
 */
export function useDisplaySerif(wanted = true): string {
  const [className, setClassName] = useState(loaded ?? '');
  useEffect(() => {
    if (!wanted || className) return;
    let cancelled = false;
    import('@/lib/fonts').then(
      ({ displaySerif }) => {
        loaded = displaySerif.className;
        if (!cancelled) setClassName(loaded);
      },
      () => {
        // The heading stays in the body font.
      }
    );
    return () => {
      cancelled = true;
    };
  }, [wanted, className]);
  return className;
}
