import type { Metadata } from 'next';
import { Lock } from 'lucide-react';
import { requireOrganizer } from '@/lib/organizer';
import { DOCUMENT_CONTENT_TYPES, MAX_DOCUMENT_BYTES, MAX_DOCUMENTS_PER_VENDOR } from '@/lib/vendorProfile';
import { Callout, type LockerDocument } from '@/components/vendor/bits';
import { DocumentList } from '@/components/vendor/DocumentLocker';
import { DocumentUpload } from '@/components/vendor/DocumentUpload';
import { SectionCard as FormSection } from '@/components/vendor/fields';
import { documentHistory, vendorNeeds } from '@/lib/compliance';
import { VendorNeeds } from '@/components/compliance/VendorNeeds';
import { cachedVendorOverview } from '../_lib/overview';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Your documents',
  robots: { index: false, follow: false },
};

export default async function VendorDocumentsPage() {
  const user = await requireOrganizer('/vendor/documents');
  const overview = await cachedVendorOverview(user);
  const [needs, history] = await Promise.all([vendorNeeds(user), overview.vendorId ? documentHistory(overview.vendorId) : new Map()]);
  const limits = { enabled: overview.documentsEnabled, maxBytes: MAX_DOCUMENT_BYTES, contentTypes: DOCUMENT_CONTENT_TYPES };
  const documents: LockerDocument[] = overview.documents.map((document) => ({
    id: document.id,
    label: document.label,
    contentType: document.contentType,
    size: document.size,
    expiresOn: document.expiresOn,
    expired: document.expired,
    usedBy: document.usedBy,
    history: (history.get(document.id) ?? []).map((version: { id: string; expiresOn: string | null; replacedAt: Date }) => ({
      id: version.id,
      expiresOn: version.expiresOn,
      replacedAt: version.replacedAt.toISOString(),
    })),
  }));
  const full = documents.length >= MAX_DOCUMENTS_PER_VENDOR;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>

      <p className="flex items-start gap-2 px-1 text-sm text-zinc-600 dark:text-zinc-400">
        <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-zinc-400" />
        Visible only to you, our team and markets you share with.
      </p>

      <VendorNeeds needs={needs} limits={limits} />

      {!overview.documentsEnabled ? (
        <Callout title="Document uploads are not available yet">
          You can still apply to markets.
        </Callout>
      ) : full ? (
        <Callout tone="waiting" title={`You have ${MAX_DOCUMENTS_PER_VENDOR} documents, the most you can keep`}>
          Delete one you no longer need to add another.
        </Callout>
      ) : (
        <FormSection title="Add a document">
          <DocumentUpload maxBytes={MAX_DOCUMENT_BYTES} contentTypes={DOCUMENT_CONTENT_TYPES} />
        </FormSection>
      )}

      {documents.length > 0 && <section aria-labelledby="locker" className="space-y-3 pt-2">
        <h2 id="locker" className="text-lg font-semibold tracking-tight">
          Your documents
        </h2>
        <DocumentList documents={documents} limits={limits} />
      </section>}
    </div>
  );
}
