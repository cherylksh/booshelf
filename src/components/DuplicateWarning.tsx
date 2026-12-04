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
    <div role="alert" className="rounded-[4px] border border-red-700 bg-cat-card p-6 font-typewriter text-sm text-cat-ink">
      <h2 className="mb-3 border-b border-cat-rule pb-2 font-display text-[22px] font-normal leading-[1.4]">This receipt looks familiar</h2>
      <p>
        It matches receipt <strong data-testid="duplicate-source-id">{duplicateOf.sourceId}</strong>, saved on{" "}
        <time data-testid="duplicate-created-at" dateTime={duplicateOf.createdAt}>
          {formatCreatedAt(duplicateOf.createdAt)}
        </time>
        . Importing it again may add the same items twice.
      </p>
      <div className="mt-4 flex justify-start gap-2">
        <button type="button" onClick={onCancel} className="rounded-[3px] border border-cat-field bg-cat-card px-4 py-[10px] text-[13px] font-bold text-cat-ink">
          Cancel
        </button>
        <button
          type="button"
          onClick={onImportAnyway}
          className="rounded-[3px] border border-cat-green bg-cat-green px-4 py-[10px] text-[13px] font-bold text-[#fff9eb] disabled:opacity-60"
        >
          Import anyway
        </button>
      </div>
    </div>
  );
}
