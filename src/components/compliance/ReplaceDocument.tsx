'use client';

import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { replaceDocumentAction } from '@/app/(app)/vendor/documents/actions';
import { DocumentUpload } from '@/components/vendor/DocumentUpload';
import { ExpiryPicker } from '@/components/vendor/ExpiryPicker';

/**
 * Swap a document for a new copy: say when the new one runs out, pick the
 * file, done. The document keeps its place at every market that has it, and
 * the old copy stays under History.
 */
export function ReplaceDocumentDialog({
  document,
  needsExpiry,
  maxBytes,
  contentTypes,
  onClose,
}: {
  document: { id: string; label: string; expiresOn: string | null };
  /** A market's rule needs a date, or the old copy had one. */
  needsExpiry: boolean;
  maxBytes: number;
  contentTypes: string[];
  onClose: () => void;
}) {
  const [expires, setExpires] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const waitingOnDate = needsExpiry && !expires;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-5 sm:p-6">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="break-words">Replace {document.label}</DialogTitle>
          <DialogDescription>
            Upload the new copy once. Every market that has the old one gets the new one, and the old copy is kept in your history.
          </DialogDescription>
        </DialogHeader>
        {done ? (
          <p role="status" className="rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-sm font-medium text-green-900 dark:border-green-900/60 dark:bg-green-950/30 dark:text-green-200">
            {done}
          </p>
        ) : (
          <div className="flex flex-col gap-4">
            <ExpiryPicker value={expires} onChange={setExpires} required={needsExpiry} />
            <DocumentUpload
              compact
              defaultLabel={document.label}
              maxBytes={maxBytes}
              contentTypes={contentTypes}
              disabled={waitingOnDate}
              buttonLabel={waitingOnDate ? 'Pick the date first' : 'Choose the new file'}
              onStored={async (file) => {
                const result = await replaceDocumentAction(document.id, { pathname: file.pathname, expires_on: expires });
                if (!result.ok) return result;
                setDone(result.message ?? 'Replaced.');
                return { ok: true };
              }}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
