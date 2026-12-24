import type { Metadata } from 'next';
import { Lock } from 'lucide-react';
import { requireOrganizer } from '@/lib/organizer';
import { DOCUMENT_CONTENT_TYPES, MAX_DOCUMENT_BYTES, MAX_DOCUMENTS_PER_VENDOR } from '@/lib/vendorProfile';
import { Callout, type LockerDocument } from '@/components/vendor/bits';
import { DocumentList } from '@/components/vendor/DocumentLocker';
import { DocumentUpload } from '@/components/vendor/DocumentUpload';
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
      <h1 className="sr-only">Documents</h1>

      <p className="flex items-start gap-2 px-1 text-sm text-zinc-600 dark:text-zinc-400">
        <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-zinc-400" />
        Visible only to you, our team and markets you share with.
      </p>

      <VendorNeeds needs={needs} limits={limits} />

      {!overview.documentsEnabled ? (
        <Callout title="Uploads unavailable">You can still apply.</Callout>
      ) : full ? (
        <Callout tone="waiting" title={`${MAX_DOCUMENTS_PER_VENDOR} document limit reached`}>
          Remove an old file before adding another.
        </Callout>
      ) : (
        <details open={(documents.length === 0 && !needs.markets.some((market) => market.items.length > 0)) || undefined} className="border-t">
          <summary className="cursor-pointer py-3 text-sm font-medium text-green-800 dark:text-green-300">Add a document</summary>
          <DocumentUpload maxBytes={MAX_DOCUMENT_BYTES} contentTypes={DOCUMENT_CONTENT_TYPES} />
        </details>
      )}

      {documents.length > 0 && (
        <section aria-labelledby="locker" className="space-y-3 pt-2">
          <h2 id="locker" className="text-lg font-semibold tracking-tight">
            Saved files
          </h2>
          <DocumentList documents={documents} limits={limits} />
        </section>
      )}
    </div>
  );
}
