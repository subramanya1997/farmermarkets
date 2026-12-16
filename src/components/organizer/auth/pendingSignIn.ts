import { looksLikeEmail } from './FormBits';

const SESSION_KEY = 'farmer-markets:pending-sign-in';
const LIFETIME_MS = 10 * 60_000;

// The tab can resume an email request after a reload. Never persist the code.
export function clearSignIn() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // Browser storage is optional.
  }
}

export function rememberRequest(email: string) {
  const expires = Date.now() + LIFETIME_MS;
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ email, expires }));
  } catch {
    // Browser storage is optional.
  }
  return expires;
}

export function pendingSignIn(): { email: string; expires: number } | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? 'null');
    if (!saved) return null;
    if (typeof saved.email === 'string' && looksLikeEmail(saved.email) &&
        typeof saved.expires === 'number' && saved.expires > Date.now()) return saved;
  } catch {
    // Ignore a malformed or unavailable request.
  }
  clearSignIn();
  return null;
}
