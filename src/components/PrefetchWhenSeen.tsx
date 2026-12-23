'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { onConstrainedConnection } from '@/lib/connection';

/**
 * Fetches one page when the element this sits in comes into view. Draws
 * nothing.
 *
 * For a list whose links wait to be reached for (`IntentLink`): the one page
 * a reader is likeliest to open is fetched as the list appears, and the code
 * it brings is the code every page of its kind runs, so the others open in
 * one round trip instead of two.
 */
export function PrefetchWhenSeen({ href }: { href: string }) {
  const router = useRouter();
  const spot = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    // The whole block it sits in, so it does not matter which part of a long
    // list a reader lands on.
    const node = spot.current?.parentElement;
    if (!node || typeof IntersectionObserver === 'undefined' || onConstrainedConnection()) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        router.prefetch(href);
      },
      { rootMargin: '200px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [href, router]);

  return <span ref={spot} hidden />;
}
