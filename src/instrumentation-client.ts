import {
  POSTHOG_MISSING_TOKEN_MESSAGE,
  POSTHOG_PROXY_PATH,
  POSTHOG_TOKEN,
  POSTHOG_UI_HOST,
} from '@/lib/posthogConfig';
import { currentPageProperties } from '@/lib/pageContext';
import { isAutomatedBrowser } from '@/lib/automatedBrowser';
import { posthogStarted, posthogWillNotStart } from '@/lib/posthogClient';

// The one place the browser PostHog client is initialized. Do not add a
// PostHogProvider or a second `posthog.init` anywhere else, and do not import
// `posthog-js` statically anywhere in the browser bundle: the library is
// fetched here, after the page, and reached through `@/lib/posthogClient`.
//
// Local dev shares the production project, so it stays out unless
// NEXT_PUBLIC_POSTHOG_DEV=1 asks for it: localhost testing was showing up in
// the site's real visitor numbers.
const isLocalHost =
  typeof window !== 'undefined' && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(window.location.hostname);
const captureLocally = process.env.NEXT_PUBLIC_POSTHOG_DEV === '1';

/** Uncaught errors kept from before the client started. */
const MAX_EARLY_ERRORS = 10;

/**
 * Run `start` once the page has done its own work: at the first idle moment
 * after `load`, or at the reader's first touch, key or scroll, whichever
 * comes first. Not later than that: a visit that ends before the library
 * arrives is a visit PostHog never hears about.
 */
function whenPageSettles(start: () => void) {
  const interactions = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;
  let started = false;
  const go = () => {
    if (started) return;
    started = true;
    for (const type of interactions) window.removeEventListener(type, go, true);
    start();
  };
  for (const type of interactions) window.addEventListener(type, go, { capture: true, passive: true });
  const afterLoad = () => {
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(go, { timeout: 1000 });
    else window.setTimeout(go, 0);
  };
  if (document.readyState === 'complete') afterLoad();
  else window.addEventListener('load', afterLoad, { once: true });
}

function startPosthog(token: string) {
  // Where and when the visit began, in case the reader has moved on by the
  // time the library arrives.
  const landing = { href: window.location.href, pathname: window.location.pathname, at: new Date() };
  // Errors thrown before the library is here still reach Error Tracking.
  const earlyErrors: unknown[] = [];
  const keepError = (event: ErrorEvent | PromiseRejectionEvent) => {
    if (earlyErrors.length < MAX_EARLY_ERRORS) earlyErrors.push('reason' in event ? event.reason : event.error ?? event.message);
  };
  window.addEventListener('error', keepError);
  window.addEventListener('unhandledrejection', keepError);

  whenPageSettles(() => {
    import('posthog-js')
      .then(({ default: posthog }) => {
        window.removeEventListener('error', keepError);
        window.removeEventListener('unhandledrejection', keepError);
        posthog.init(token, {
          api_host: POSTHOG_PROXY_PATH,
          ui_host: POSTHOG_UI_HOST,
          // Dated defaults: history-based pageviews and pageleaves for App Router
          // navigations, plus the current autocapture and replay behavior.
          defaults: '2026-05-30',
          // The site has no accounts, so every visitor stays anonymous.
          person_profiles: 'identified_only',
          // Unhandled errors and promise rejections go to Error Tracking.
          capture_exceptions: true,
          // Session replay is switched on in the PostHog project settings. Inputs
          // stay masked so contact details typed into forms are never recorded.
          session_recording: { maskAllInputs: true },
          // Most raw traffic is a crawler fleet running real Chrome; the ones that
          // admit to being automated are tagged so PostHog filters can drop them.
          loaded: (client) => {
            if (navigator.webdriver) client.register({ is_automation: true });
          },
          // Every event, page views included, says what kind of page it came from
          // (page_type, plus page_state / page_city / page_market where they apply).
          // An event's own properties win over these. Replay chunks are skipped:
          // they already belong to a session whose page views carry the context.
          //
          // The page is the one the event names, not the one showing: an event
          // kept from before the library arrived (src/lib/analytics.ts) can be
          // sent after the reader has moved on, and must not pick up the next
          // page's market or city.
          before_send: (event) => {
            if (event && event.event !== '$snapshot') {
              const named: unknown = event.properties?.$pathname;
              const pathname = typeof named === 'string' && named ? named : window.location.pathname;
              event.properties = { ...currentPageProperties(pathname), ...event.properties };
            }
            return event;
          },
        });
        // The first page view PostHog records is for the page it starts on. A
        // reader who clicked through before that still landed somewhere. By
        // path, as PostHog counts page views: a jump to an anchor on the same
        // page is not a second one.
        if (window.location.pathname !== landing.pathname) {
          posthog.capture(
            '$pageview',
            { $current_url: landing.href, $pathname: landing.pathname, ...currentPageProperties(landing.pathname) },
            { timestamp: landing.at }
          );
        }
        for (const error of earlyErrors) posthog.captureException(error);
        posthogStarted(posthog);
      })
      .catch(() => {
        // Blocked or offline: the site works without analytics.
        posthogWillNotStart();
      });
  });
}

// Headless browsers that name themselves (see automatedBrowser.ts) are never
// counted: one such fleet was most of the site's recorded traffic.
if (POSTHOG_TOKEN && (!isLocalHost || captureLocally) && !isAutomatedBrowser()) {
  startPosthog(POSTHOG_TOKEN);
} else {
  posthogWillNotStart();
  if (!POSTHOG_TOKEN && process.env.NODE_ENV === 'development') console.error(POSTHOG_MISSING_TOKEN_MESSAGE);
}
