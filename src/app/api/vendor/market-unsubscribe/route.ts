/**
 * Stops one market's emails for one vendor. Two callers:
 * - a mail client's one-click unsubscribe (RFC 8058), which posts
 *   `List-Unsubscribe=One-Click` to this URL and only needs a 200;
 * - an old or hand-typed GET, which is sent to the page that asks first
 *   (`/market-emails?token=...`). Opening a link never changes anything, so
 *   a mail scanner that follows every link does not unsubscribe anyone.
 *
 * No origin check and no sign-in: the token is the authorization. Unknown
 * tokens get the same answer as known ones.
 */
import { NextResponse } from 'next/server';
import { DatabaseUnavailableError } from '@/db';
import { stopMarketEmailByToken } from '@/lib/marketMessages';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TOKEN = /^[A-Za-z0-9_-]{20,100}$/;

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token') ?? '';
  const page = new URL('/market-emails', request.url);
  if (TOKEN.test(token)) page.searchParams.set('token', token);
  return NextResponse.redirect(page, 303);
}

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const oneClick = form?.get('List-Unsubscribe') === 'One-Click';
  const token = new URL(request.url).searchParams.get('token') ?? '';

  let done = true;
  try {
    await stopMarketEmailByToken(token);
  } catch (error) {
    if (!(error instanceof DatabaseUnavailableError)) throw error;
    done = false;
  }
  if (oneClick) return new NextResponse(done ? 'Unsubscribed' : 'Try again later', { status: done ? 200 : 503 });
  return NextResponse.redirect(new URL(`/market-emails?status=${done ? 'stopped' : 'unavailable'}`, request.url), 303);
}
