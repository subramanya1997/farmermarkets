import { startVendorPreviewAction } from '@/app/(app)/vendor/actions';
import { VENDOR_PREVIEW_NEW } from '@/lib/vendors';
import { Panel } from '@/components/admin/bits';
import { SubmitButton } from './SubmitButton';

export function VendorPreviewPicker() {
  return (
    <Panel title="Vendor onboarding preview">
      <div className="space-y-3 px-4 py-3">
        <p className="text-sm text-muted-foreground">Preview a blank vendor account. Changes in this preview are never saved.</p>
        <form action={startVendorPreviewAction.bind(null, VENDOR_PREVIEW_NEW)}>
          <SubmitButton variant="outline" className="h-11 w-full sm:h-9 sm:w-auto">
            See what a new vendor sees
          </SubmitButton>
        </form>
      </div>
    </Panel>
  );
}
