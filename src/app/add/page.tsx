"use client";

import Link from "next/link";
import { useState } from "react";
import { DuplicateWarning } from "../../components/DuplicateWarning";
import { MailboxCard } from "../../components/MailboxCard";
import { ManualEntryForm } from "../../components/ManualEntryForm";
import { ProposalCard } from "../../components/ProposalCard";
import { useCatalogue } from "../../lib/catalogue/useCatalogue";
import { fileManualEntry, type FilingBlockReason, type FilingDecision, type FilingOptions, type ManualEntryInput } from "../../lib/receipt-import/filing";
import { MAX_RECEIPT_CHARS, RESTING_MESSAGE, useReceiptImport } from "../../lib/receipt-import/pipeline";
import type { ProposalFieldName } from "../../lib/receipt-import/proposal-view";

const SAVE_ERROR_MESSAGE = "That item could not be saved. It is still here, so you can try again.";

const BLOCKED_MESSAGE: Record<FilingBlockReason, string> = {
  "invalid-owner-label": "Choose Personal or Shared as the owner before filing.",
  "invalid-quantity": "Quantity must be a whole number of 1 or more before this can be filed.",
  "confirmation-required": "Please confirm the large quantity before filing.",
};

/**
 * Add_Receipts_Screen: paste receipt text, review proposals, file them.
 *
 * Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 3.11, 8.2, 8.3, 9.2, 9.3, 9.5, 11.5, 11.6, 12.1
 */
export default function AddReceiptsPage() {
  const cat = useCatalogue();
  const imp = useReceiptImport(cat);
  const { state } = imp;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [manualCallNumbers, setManualCallNumbers] = useState<string[]>([]);

  const callNumbers = [...imp.createdCallNumbers, ...manualCallNumbers];
  const pending = state.proposals.filter((p) => p.decision === undefined);
  const noProducts = state.stage === "failed" && state.failureReason === "no-products";

  async function decide(proposalId: string, decision: FilingDecision, options?: FilingOptions) {
    setBusy(true);
    try {
      await imp.decide(proposalId, decision, options);
    } finally {
      setBusy(false);
    }
  }

  async function submitManual(input: ManualEntryInput) {
    if (!state.source) return;
    const result = await fileManualEntry(
      {
        addItemFromExtraction: (i, sourceId) => cat.addItemFromExtraction(i, sourceId),
        addSiblingUnit: (productId, i, sourceId) => cat.addSiblingUnit(productId, i, sourceId),
      },
      input,
      state.source.sourceId,
    );
    if (result.callNumbers.length > 0) setManualCallNumbers((prev) => [...prev, ...result.callNumbers]);
    if (result.status === "failed") throw new Error(SAVE_ERROR_MESSAGE);
    if (result.status === "blocked") throw new Error(BLOCKED_MESSAGE[result.reason]);
    if (result.status === "invalid") {
      throw new Error(result.errors.name ?? result.errors.category ?? "Check the form and try again.");
    }
  }

  const inputMessage =
    state.stage === "idle" && state.inputError === "empty"
      ? "Please paste some receipt text first."
      : state.stage === "idle" && state.inputError === "too-long"
        ? `Receipt text is limited to ${MAX_RECEIPT_CHARS.toLocaleString("en-US")} characters. Please shorten it.`
        : null;

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 font-mono text-stone-900">
      <header className="flex items-baseline justify-between border-b-2 border-stone-700 pb-2">
        <h1 className="text-2xl font-bold">Add receipts</h1>
        <Link href="/" className="underline">
          Back to the drawer
        </Link>
      </header>

      {callNumbers.length > 0 ? (
        <p role="status" data-testid="filed-confirmation" className="border border-stone-700 bg-amber-50 p-3 text-sm">
          Filed. New call number{callNumbers.length === 1 ? "" : "s"}: {callNumbers.join(", ")}
        </p>
      ) : null}

      {imp.storeError ? (
        <div role="alert" className="border border-red-700 bg-amber-50 p-3 text-sm text-red-800">
          <p>{SAVE_ERROR_MESSAGE}</p>
          <button type="button" onClick={imp.dismissStoreError} className="mt-2 border border-red-700 px-3 py-1">
            Dismiss
          </button>
        </div>
      ) : null}

      {state.stage === "idle" || state.stage === "saving" ? (
        <section className="space-y-2">
          <label className="block text-sm uppercase tracking-wide text-stone-700" htmlFor="receipt-text">
            Paste receipt text
          </label>
          <textarea
            id="receipt-text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={10}
            disabled={state.stage === "saving"}
            aria-invalid={inputMessage ? true : undefined}
            aria-describedby={inputMessage ? "receipt-error" : "receipt-note"}
            className="w-full border border-stone-500 bg-white p-2 text-sm text-stone-900"
          />
          {inputMessage ? (
            <p id="receipt-error" role="alert" className="text-sm text-red-800">
              {inputMessage}
            </p>
          ) : null}
          <p id="receipt-note" className="text-xs text-stone-600">
            Receipts sent for extraction may be used by Google to improve its products. For demonstrations, use
            made-up receipts.
          </p>
          <button
            type="button"
            disabled={state.stage === "saving"}
            onClick={() => imp.submit(text)}
            className="border border-stone-900 bg-stone-900 px-3 py-1 text-sm text-white"
          >
            {state.stage === "saving" ? "Saving…" : "Read receipt"}
          </button>
        </section>
      ) : null}

      {state.stage === "duplicate-warning" && state.duplicateOf ? (
        <DuplicateWarning
          duplicateOf={state.duplicateOf}
          onImportAnyway={imp.confirmDuplicateImport}
          onCancel={imp.cancelDuplicate}
        />
      ) : null}

      {state.stage === "extracting" ? (
        <p role="status" className="text-sm">
          The librarian is reading your receipt…
        </p>
      ) : null}

      {state.stage === "reviewing" && state.source ? (
        <section className="space-y-3" aria-label="Proposals to review">
          {pending.length === 0 ? (
            <p role="status" className="text-sm">
              All proposals reviewed.
            </p>
          ) : (
            pending.map((p) => (
              <ProposalCard
                key={p.proposalId}
                proposal={p}
                catalogue={cat.catalogue}
                source={state.source!}
                busy={busy}
                onEdit={(id, field: ProposalFieldName, value) => imp.editField(id, field, value)}
                onDecide={(id, decision, options) => void decide(id, decision, options)}
                errorMessage={
                  imp.filingBlocked?.proposalId === p.proposalId
                    ? BLOCKED_MESSAGE[imp.filingBlocked.reason]
                    : undefined
                }
              />
            ))
          )}
          <button type="button" onClick={imp.enterByHand} className="border border-stone-500 px-3 py-1 text-sm">
            Enter by hand
          </button>
        </section>
      ) : null}

      {noProducts ? (
        <section role="alert" className="space-y-2 border border-stone-500 bg-amber-50 p-3 text-sm">
          <p>No products were found in that receipt.</p>
          <button type="button" onClick={imp.enterByHand} className="border border-stone-900 px-3 py-1">
            Enter by hand
          </button>
        </section>
      ) : null}

      {state.stage === "failed" && !noProducts ? (
        <section role="alert" className="space-y-2 border border-red-700 bg-amber-50 p-3 text-sm">
          <p>{RESTING_MESSAGE}</p>
          <div className="flex gap-2">
            <button type="button" onClick={imp.retry} className="border border-stone-900 bg-stone-900 px-3 py-1 text-white">
              Try again
            </button>
            <button type="button" onClick={imp.enterByHand} className="border border-stone-500 px-3 py-1">
              Enter by hand
            </button>
          </div>
        </section>
      ) : null}

      {state.stage === "manual-entry" ? <ManualEntryForm catalogue={cat.catalogue} onSubmit={submitManual} /> : null}

      <MailboxCard />
    </main>
  );
}
