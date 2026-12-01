'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/**
 * Keeps unsaved work from vanishing, in every dashboard. While `when` is true:
 * - closing or reloading the tab, or a link to another site, gets the
 *   browser's own "Leave site?" prompt;
 * - tapping any link to another page in the app (the menu, the tab bar, a link
 *   in the page) asks first, in a dialog.
 *
 * Next's client navigation never fires `beforeunload`, so links are caught
 * with one capturing click listener on the window. It only calls
 * `preventDefault()`: `next/link` skips the navigation when the click is
 * already prevented, and sheets still close as usual. The browser's Back
 * button is not covered.
 */
export function LeaveGuard({
  when,
  title = 'Leave without sending?',
  description = 'Your changes are not sent yet. If you leave now, they are lost.',
}: {
  /** True while there is work that would be lost. */
  when: boolean;
  title?: string;
  description?: string;
}) {
  const router = useRouter();
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!when) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Older Safari only shows the prompt when returnValue is set.
      event.returnValue = '';
    };
    const intercept = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if ((anchor.target && anchor.target !== '_self') || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      // Other sites unload the page, so beforeunload asks. A link to this same page only scrolls.
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      event.preventDefault();
      // A dropdown menu skips its own close once the click is prevented, so close it here.
      if (anchor.closest('[role="menu"]')) {
        anchor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      }
      setTarget(`${url.pathname}${url.search}${url.hash}`);
    };
    window.addEventListener('beforeunload', warn);
    window.addEventListener('click', intercept, true);
    return () => {
      window.removeEventListener('beforeunload', warn);
      window.removeEventListener('click', intercept, true);
    };
  }, [when]);

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:p-6">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full sm:h-9 sm:w-auto"
            onClick={() => {
              const href = target;
              setTarget(null);
              if (href) router.push(href);
            }}
          >
            Leave
          </Button>
          <DialogClose asChild>
            <Button type="button" className="h-11 w-full bg-green-700 text-white hover:bg-green-800 sm:h-9 sm:w-auto dark:bg-green-700 dark:hover:bg-green-600">
              Keep editing
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
