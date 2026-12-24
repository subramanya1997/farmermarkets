import type { Metadata } from 'next';
import Link from 'next/link';
import { Download } from 'lucide-react';
import { requireOrganizer } from '@/lib/organizer';
import { deskVendor } from '@/lib/vendors';
import { vendorFootprint } from '@/lib/vendorReach';
import { vendorPagePublic } from '@/lib/vendorRules';
import { qrSvg, scanUrl } from '@/lib/vendorQr';
import { FootprintChart } from '@/components/vendor/FootprintChart';
import { Callout, LINK } from '@/components/vendor/bits';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Footprint',
  robots: { index: false, follow: false },
};

function Stat({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="border-t pt-4">
      <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900 tabular-nums dark:text-zinc-50">{value.toLocaleString('en-US')}</p>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">{hint}</p>
    </div>
  );
}

export default async function VendorFootprintPage() {
  const user = await requireOrganizer('/vendor/footprint');
  const vendor = await deskVendor(user);
  const live = vendor ? vendorPagePublic({ hasLiveProfile: vendor.profile !== null, suspended: vendor.suspendedAt !== null }) : false;
  const [footprint, svg] = await Promise.all([vendorFootprint(user), vendor && live ? qrSvg(vendor.slug) : Promise.resolve(null)]);
  const url = vendor && live ? scanUrl(vendor.slug) : null;
  const download = cn(buttonVariants({ variant: 'outline' }), 'w-full sm:w-auto');

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="sr-only">Reach and QR code</h1>

      {svg && url ? (
        <section aria-labelledby="qr-heading">
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-start sm:gap-6">
            <div
              role="img"
              aria-label="Your stall QR code"
              className="size-48 shrink-0 overflow-hidden rounded-lg bg-white [&>svg]:size-full"
              // Generated on this server by the qrcode library from our own URL; no user text inside.
              dangerouslySetInnerHTML={{ __html: svg }}
            />
            <div className="flex w-full min-w-0 flex-col gap-3">
              <h2 id="qr-heading" className="text-lg font-semibold tracking-tight">
                Your stall QR code
              </h2>
              <p className="text-sm text-zinc-600 dark:text-zinc-400">Print at least 2 inches wide. Shoppers scan to follow you.</p>
              <p className="text-sm break-all text-zinc-500 dark:text-zinc-400">{url.replace(/^https?:\/\//, '')}</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <a href="/vendor/footprint/qr?format=png" download className={download}>
                  <Download aria-hidden="true" />
                  Download PNG
                </a>
                <a href="/vendor/footprint/qr?format=svg" download className={download}>
                  <Download aria-hidden="true" />
                  Download SVG
                </a>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <Callout tone="info" title="QR code available when your page goes live">
          <Link href="/vendor/profile" className={LINK}>
            See your profile
          </Link>
        </Callout>
      )}

      {footprint ? (
        <section aria-labelledby="reach-heading" className="space-y-3">
          <h2 id="reach-heading" className="text-lg font-semibold tracking-tight">
            Reach
          </h2>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Stat label="Scans" value={footprint.totals.scans30} hint="Last 30 days" />
            <Stat label="Followers" value={footprint.totals.follows} hint={`${footprint.totals.follows30.toLocaleString('en-US')} new`} />
            <Stat label="All scans" value={footprint.totals.scans} hint="Since the start" />
          </div>
          <div className="border-t pt-4">
            <FootprintChart hours={footprint.hours} serverToday={new Date().toISOString().slice(0, 10)} />
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Only totals are shown. Repeat scans from one phone within 30 minutes count once.
          </p>
        </section>
      ) : null}
    </div>
  );
}
