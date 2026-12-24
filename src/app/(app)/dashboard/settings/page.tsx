import type { Metadata } from 'next';
import Link from 'next/link';
import { requireOrganizer } from '@/lib/organizer';
import { NameForm, PasswordForm } from '@/components/organizer/dashboard/AccountForms';
import { withNext } from '@/components/organizer/auth/nextPath';
import { PageHeader, SettingsSection, SettingsSections, TEXT_LINK } from '@/components/dashboard/DocBits';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Settings',
  robots: { index: false, follow: false },
};

export default async function SettingsPage() {
  const user = await requireOrganizer('/dashboard/settings');

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader title="Settings" />

      <SettingsSections>
        <SettingsSection title="Profile">
          <div className="flex flex-col gap-5 p-5 sm:p-6">
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Sign-in email</p>
              <p className="text-sm break-all text-zinc-700 dark:text-zinc-300">{user.email}</p>
            </div>
            <NameForm initialName={user.name} />
          </div>
        </SettingsSection>

        <SettingsSection title="Password">
          <div className="p-5 sm:p-6">
            <PasswordForm forgotHref={withNext('/forgot-password', '/dashboard/settings')} />
          </div>
        </SettingsSection>

        <SettingsSection title="Email updates">
          <div className="space-y-3 p-5 text-sm leading-6 text-zinc-700 sm:p-6 dark:text-zinc-300">
            <p>We email you about account security, claims, listing reviews and vendor applications. These emails are required.</p>
            <p>Check photo status in your listing. <Link href="/dashboard/help#contact" className={TEXT_LINK}>Contact us</Link></p>
          </div>
        </SettingsSection>
      </SettingsSections>
    </div>
  );
}
