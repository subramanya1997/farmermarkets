import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonVariants } from '@/components/ui/button';
import { Download, Eye, Megaphone } from 'lucide-react';
import { startVendorPreviewAction } from '@/app/(app)/vendor/actions';
import { requireAdmin } from '@/lib/organizer';
import { adminVendors, VENDOR_PREVIEW_NEW } from '@/lib/vendors';
import { VendorsTable, type VendorTableRow } from '@/components/admin/VendorsTable';
import { VendorInviteForm } from '@/components/admin/VendorInviteForm';
import { SubmitButton } from '@/components/admin/SubmitButton';
import { privateVendorName, vendorStatus } from '@/components/admin/VendorStatus';
import { formatTimestamp, timeAgo } from '@/components/admin/format';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Vendors',
  robots: { index: false, follow: false },
};

const LINK_BUTTON = buttonVariants({ variant: 'outline' });

export default async function AdminVendorsPage() {
  await requireAdmin();
  const vendors = await adminVendors();

  const rows: VendorTableRow[] = vendors.map((vendor) => ({
    id: vendor.id,
    name: vendor.marketOnly ? privateVendorName(vendor.id) : vendor.name,
    email: vendor.marketOnly ? '' : vendor.email,
    status: vendor.marketOnly ? 'private' : vendorStatus(vendor),
    source: vendor.marketOnly ? 'market-only' : vendor.source,
    joined: timeAgo(vendor.createdAt),
    joinedTitle: formatTimestamp(vendor.createdAt),
    listed: vendor.markets.approved.map((market) => market.name),
    waiting: vendor.markets.pending.map((market) => market.name),
  }));
  const live = rows.filter((row) => row.status === 'live' || row.status === 'live-update').length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="sr-only">Vendors</h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {live} live {live === 1 ? 'profile' : 'profiles'} · Newest first
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
          {/* A plain link on purpose: the CSV is a download and must not be prefetched. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/admin/vendors/export" className={LINK_BUTTON}>
            <Download className="size-4" aria-hidden="true" />
            Export CSV
          </a>
          <Link href="/admin/vendors/announce" className={LINK_BUTTON}>
            <Megaphone className="size-4" aria-hidden="true" />
            Announcement
          </Link>
          <form action={startVendorPreviewAction.bind(null, VENDOR_PREVIEW_NEW)}>
            <SubmitButton variant="outline" className="w-full sm:w-auto" icon={<Eye aria-hidden="true" />}>
              Preview onboarding
            </SubmitButton>
          </form>
        </div>
      </div>

      {/* The list first: finding a vendor is the common job, inviting one the rare one. */}
      <VendorsTable rows={rows} />
      <VendorInviteForm />
    </div>
  );
}
