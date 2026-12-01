import type { Metadata } from 'next';
import Link from 'next/link';
import { requireOrganizer } from '@/lib/organizer';
import { NameForm, PasswordForm } from '@/components/organizer/dashboard/AccountForms';
import { withNext } from '@/components/organizer/auth/nextPath';
import { DocList, PageHeader, SettingsSection, SettingsSections, TEXT_LINK } from '@/components/dashboard/DocBits';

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
        <SettingsSection title="Profile" description="Your name and the email you sign in with.">
          <div className="flex flex-col gap-5 p-5 sm:p-6">
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">Email</p>
              <p className="text-sm break-all text-zinc-700 dark:text-zinc-300">{user.email}</p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">You sign in with this email, and it is where we send review updates.</p>
            </div>
            <NameForm initialName={user.name} />
          </div>
        </SettingsSection>

        <SettingsSection title="Password" description="Use at least 10 characters. You can sign out of your other devices at the same time.">
          <div className="p-5 sm:p-6">
            <PasswordForm forgotHref={withNext('/forgot-password', '/dashboard/settings')} />
          </div>
        </SettingsSection>

        <SettingsSection title="Email updates" description="What we send, and why there is nothing to switch off.">
          <div className="space-y-3 p-5 text-sm leading-6 text-zinc-700 sm:p-6 dark:text-zinc-300">
            <p>We only email {user.email} about your account and your listings:</p>
            <DocList>
              <li>Whether your claim for a market was approved.</li>
              <li>Whether an update you sent was published, with a note from us when it was not.</li>
              <li>When a vendor applies to sell at your market.</li>
              <li>Confirming your email and resetting your password, when you ask for them.</li>
            </DocList>
            <p>
              These come with having an account, so there is nothing to switch on or off. Photos are the exception: we do
              not email about them, and each one shows as waiting or live on your market&apos;s page here.{' '}
              <Link href="/dashboard/help#contact" className={TEXT_LINK}>
                Questions? Get in touch
              </Link>
              .
            </p>
          </div>
        </SettingsSection>
      </SettingsSections>
    </div>
  );
}
