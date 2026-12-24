import type { Metadata } from 'next';
import { Mail } from 'lucide-react';
import { requireOrganizer } from '@/lib/organizer';
import { NameForm } from '@/components/organizer/dashboard/AccountForms';
import { PageHeader, SettingsSection, SettingsSections } from '@/components/dashboard/DocBits';
import { AnnouncementsToggle } from '@/components/vendor/AnnouncementsToggle';
import { VendorMarketAlerts } from '@/components/vendor/VendorMarketAlerts';
import { discoveryOrigin } from '../_lib/discovery';
import { cachedVendorOverview } from '../_lib/overview';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Settings',
  robots: { index: false, follow: false },
};

export default async function VendorSettingsPage() {
  const user = await requireOrganizer('/vendor/settings');
  const overview = await cachedVendorOverview(user);
  const origin = await discoveryOrigin(overview);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Settings" />

      <SettingsSections>
        <SettingsSection title="Account">
          <div className="flex flex-col gap-5 py-1">
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Sign-in email</p>
              <p className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
                <Mail aria-hidden="true" className="size-4 shrink-0 text-zinc-400" />
                <span className="min-w-0 break-all">{user.email}</span>
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Markets you apply to see this email. Shoppers don’t.</p>
            </div>
            <NameForm initialName={user.name} />
          </div>
        </SettingsSection>

        <SettingsSection title="Notifications">
          <div className="space-y-4">
            <VendorMarketAlerts origin={origin} />
            <AnnouncementsToggle optedOut={overview.announcementsOptOut} />
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              We still email you sign-in codes, review decisions and document requests.
            </p>
          </div>
        </SettingsSection>
      </SettingsSections>
    </div>
  );
}
