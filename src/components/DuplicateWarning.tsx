"use client";

import type { Source } from "../lib/catalogue/types";

export interface DuplicateWarningProps {
  /** The stored Receipt_Source whose fingerprint matches the submission. */
  duplicateOf: Source;
  onImportAnyway: () => void;
  onCancel: () => void;
}

function formatCreatedAt(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

/**
 * Warns that pasted text matches an already saved receipt. Names that Source
 * and when it was created, and offers "Import anyway" and "Cancel".
 *
 * Requirements: 8.2, 8.3
 */
export function DuplicateWarning({ duplicateOf, onImportAnyway, onCancel }: DuplicateWarningProps) {
  return (
    <div role="alert" className="rounded-sm border border-red-700 bg-amber-50 p-4 font-mono text-sm text-stone-900">
      <h2 className="mb-2 border-b-2 border-red-700 pb-1 text-lg font-bold">This receipt looks familiar</h2>
      <p>
        It matches receipt <strong data-testid="duplicate-source-id">{duplicateOf.sourceId}</strong>, saved on{" "}
        <time data-testid="duplicate-created-at" dateTime={duplicateOf.createdAt}>
          {formatCreatedAt(duplicateOf.createdAt)}
        </time>
        . Importing it again may add the same items twice.
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="border border-stone-500 px-3 py-1">
          Cancel
        </button>
        <button
          type="button"
          onClick={onImportAnyway}
          className="border border-stone-900 bg-stone-900 px-3 py-1 text-white"
        >
          Import anyway
        </button>
      </div>
    </div>
  );
}
