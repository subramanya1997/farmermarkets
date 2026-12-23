import type { PostHog } from 'posthog-js';

/**
 * The browser's PostHog client, once it is running.
 *
 * The library is about 100 KB compressed, a quarter of the JavaScript a page
 * used to need before it could respond. `instrumentation-client.ts` now loads
 * it after the page has settled, so nothing here may import `posthog-js`
 * itself (the type import above is erased). Code that wants the client asks
 * for it: `posthogClient()` when it can do without, `whenPosthogStarts()`
 * when the call should still happen, a moment late.
 */
let client: PostHog | null = null;
let expected = true;
const waiting: Array<(client: PostHog) => void> = [];
/** Plenty for the seconds before the client starts; a runaway caller cannot grow it. */
const MAX_WAITING = 100;

/** The running client, or null before it starts and where it never does. */
export function posthogClient(): PostHog | null {
  return client;
}

/** Run with the client: now if it is running, otherwise as soon as it starts. Dropped where it never will. */
export function whenPosthogStarts(callback: (client: PostHog) => void): void {
  if (typeof window === 'undefined') return;
  if (client) callback(client);
  else if (expected && waiting.length < MAX_WAITING) waiting.push(callback);
}

/** `instrumentation-client.ts` calls this once, after `posthog.init`. */
export function posthogStarted(started: PostHog): void {
  client = started;
  for (const callback of waiting.splice(0)) {
    try {
      callback(started);
    } catch {
      // One bad queued call must not take the rest with it.
    }
  }
}

/** No token, a local host, or an automated browser: nothing is waiting for a client that will not come. */
export function posthogWillNotStart(): void {
  expected = false;
  waiting.length = 0;
}
