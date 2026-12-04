"use client";

import Link from "next/link";
import { useState } from "react";
import { DuplicateWarning } from "../../components/DuplicateWarning";
import { SiteFooter } from "../../components/SiteFooter";
import { SiteNav } from "../../components/SiteNav";
import { MailboxCard } from "../../components/MailboxCard";
import { ManualEntryForm } from "../../components/ManualEntryForm";
import { ProposalCard } from "../../components/ProposalCard";
import { useCatalogue } from "../../lib/catalogue/useCatalogue";
import { fileManualEntry, type FilingBlockReason, type FilingDecision, type FilingOptions, type ManualEntryInput } from "../../lib/receipt-import/filing";
import { MAX_RECEIPT_CHARS, RESTING_MESSAGE, useReceiptImport } from "../../lib/receipt-import/pipeline";
import { describeProposal, type ProposalFieldName } from "../../lib/receipt-import/proposal-view";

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
  const [dismissedToast, setDismissedToast] = useState("");
  const [manualCallNumbers, setManualCallNumbers] = useState<string[]>([]);

  const callNumbers = [...imp.createdCallNumbers, ...manualCallNumbers];
  const pending = state.proposals.filter((p) => p.decision === undefined);
  const allReviewed = state.stage === "reviewing" && pending.length === 0;
  const toastKey = `${callNumbers.length}:${allReviewed}`;
  const toastParts = [
    callNumbers.length > 0 ? `Filed. New call number${callNumbers.length === 1 ? "" : "s"}: ${callNumbers.join(", ")}` : null,
    allReviewed ? "All proposals reviewed." : null,
  ].filter((part): part is string => part !== null);
  const showToast = toastParts.length > 0 && dismissedToast !== toastKey;
  const noProducts = state.stage === "failed" && state.failureReason === "no-products";

  function addAnother() {
    setText("");
    setDismissedToast(toastKey);
    imp.startOver();
  }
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

  const trayClass =
    "flex flex-col gap-4 rounded-md border-2 border-cat-wood bg-gradient-to-b from-[#724b34] via-[#93684a] to-[#775038] p-5";
  const secondaryBtn =
    "rounded-[3px] border border-cat-field bg-cat-card px-4 py-[10px] text-[13px] font-bold text-cat-ink";
  const primaryBtn =
    "rounded-[3px] border border-cat-green bg-cat-green px-4 py-[10px] text-[13px] font-bold text-[#fff9eb] disabled:opacity-60";
  const fieldsToCheck = state.source
    ? pending.reduce(
        (n, p) => n + describeProposal(p, state.source!).fields.filter((f) => f.uncertaintyMarker).length,
        0,
      )
    : 0;
  const step =
    state.stage === "extracting" ? 2 : state.stage === "reviewing" || state.stage === "manual-entry" ? 3 : 1;
  const STEPS = ["01 PASTE", "02 READ", "03 REVIEW"];
  return (
    <div className="flex min-h-screen flex-col bg-cat-page text-cat-ink">
      <SiteNav />
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-7 px-6 pb-8 pt-10">
        <header className="flex flex-wrap items-center gap-5 leading-[1.4]">
          <div className="flex min-w-0 flex-1 flex-col gap-[7px]">
            <p className="font-typewriter text-xs font-bold text-cat-muted">GROW YOUR CATALOGUE</p>
            <h1 className="font-display text-[34px] font-normal text-cat-ink">A receipt becomes a record.</h1>
            <p className="text-[15px] text-cat-muted">Paste the details. I’ll do the filing. You get the final say.</p>
            <Link href="/drawer" className="self-start text-[13px] font-bold text-cat-green hover:underline">
              ←  Back to the drawer
            </Link>
          </div>
          <ol aria-label="Steps" className="flex items-center gap-2 font-typewriter text-xs font-bold text-cat-green">
            {STEPS.map((label, i) => (
              <li key={label} className="flex items-center gap-2">
                {i > 0 ? <span aria-hidden="true">→</span> : null}
                <span
                  aria-current={step === i + 1 ? "step" : undefined}
                  className={step === i + 1 ? "border-b-2 border-cat-green" : "opacity-60"}
                >
                  {label}
                </span>
              </li>
            ))}
          </ol>
        </header>
        {imp.storeError ? (
          <div role="alert" className="rounded-[3px] border border-red-700 bg-cat-card p-3 text-sm text-red-800">
            <p>{SAVE_ERROR_MESSAGE}</p>
            <button
              type="button"
              onClick={imp.dismissStoreError}
              className="mt-2 rounded-[3px] border border-red-700 px-4 py-[10px] text-[13px] font-bold"
            >
              Dismiss
            </button>
          </div>
        ) : null}
        {state.stage === "idle" || state.stage === "saving" ? (
          <section className="flex flex-col gap-4 rounded-[4px] border border-cat-line bg-cat-card p-6">
            <label className="flex flex-col gap-4" htmlFor="receipt-text">
              <span className="font-typewriter text-xs font-bold uppercase leading-[1.4] text-cat-muted">
                01 / Paste your receipt
              </span>
              <span className="font-display text-[22px] leading-[1.4] text-cat-ink">Start with what you bought.</span>
            </label>
            <textarea
              id="receipt-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={10}
              disabled={state.stage === "saving"}
              aria-invalid={inputMessage ? true : undefined}
              aria-describedby={inputMessage ? "receipt-error" : "receipt-note"}
              className="w-full rounded-[3px] border border-cat-field bg-[#fffcf3] p-[18px] font-typewriter text-[13px] leading-[1.4] text-cat-ink"
            />
            {!inputMessage && text.trim() !== "" && state.stage === "idle" ? (
              <p className="text-xs leading-[1.4] text-cat-muted">Receipt text is ready to read.</p>
            ) : null}
            {inputMessage ? (
              <p id="receipt-error" role="alert" className="text-sm text-red-800">
                {inputMessage}
              </p>
            ) : null}
            <p id="receipt-note" className="text-xs leading-[1.4] text-cat-muted">
              Receipts sent for extraction may be used by Google to improve its products. For demonstrations, use
              made-up receipts.
            </p>
            <button
              type="button"
              disabled={state.stage === "saving"}
              onClick={() => imp.submit(text)}
              className={`self-start ${primaryBtn}`}
            >
              {state.stage === "saving" ? "Saving…" : "Read receipt"}
            </button>
            <p className="text-xs leading-[1.4] text-cat-muted">
              Only accepted cards enter your drawer. Your original receipt stays attached.
            </p>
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
          <section className={trayClass} aria-label="Reading your receipt">
            <div role="status" className="flex flex-col gap-3 rounded-[3px] bg-cat-card px-[22px] py-[18px]">
              <p className="font-typewriter text-xs font-bold uppercase text-cat-muted">
                <span aria-hidden="true" className="mr-2 inline-block motion-safe:animate-pulse">◇</span>
                Reading
              </p>
              <div aria-hidden="true" className="h-px w-full bg-cat-rule" />
              <p className="font-display text-[22px] leading-[1.4] text-cat-ink">
                The librarian is reading your receipt…
              </p>
              <div aria-hidden="true" className="flex flex-col gap-2 motion-safe:animate-pulse">
                <div className="h-3 w-2/3 rounded-[2px] bg-cat-line" />
                <div className="h-3 w-1/2 rounded-[2px] bg-cat-line" />
              </div>
            </div>
          </section>
        ) : null}
        {state.stage === "reviewing" && state.source ? (
          <section className="flex flex-col gap-4" aria-label="Proposals to review">
            {pending.length > 0 ? (
              <div className="flex flex-wrap items-center gap-4 font-typewriter text-xs font-bold leading-[1.4]">
                <p className="flex-1 text-cat-muted">02 / REVIEW PROPOSED CARDS</p>
                <p className="whitespace-pre text-cat-green">
                  {`${pending.length} card${pending.length === 1 ? "" : "s"}  ·  ${fieldsToCheck} field${fieldsToCheck === 1 ? "" : "s"} to check`}
                </p>
              </div>
            ) : null}
            {pending.length === 0 ? (
              <button type="button" onClick={addAnother} className={`self-start ${primaryBtn}`}>
                Add another receipt
              </button>
            ) : (
              <>
                <div className={trayClass}>
                  {pending.map((p) => (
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
                  ))}
                </div>
                <p className="text-xs leading-[1.4] text-cat-muted">Nothing is added until you accept.</p>
                <button type="button" onClick={imp.enterByHand} className={`self-start ${secondaryBtn}`}>
                  Enter by hand
                </button>
              </>
            )}
          </section>
        ) : null}
        {noProducts ? (
          <section role="alert" className="space-y-2 rounded-[3px] border border-cat-field bg-cat-card p-4 text-sm text-cat-ink">
            <p>No products were found in that receipt.</p>
            <button type="button" onClick={imp.enterByHand} className={secondaryBtn}>
              Enter by hand
            </button>
          </section>
        ) : null}
        {state.stage === "failed" && !noProducts ? (
          <section role="alert" className="space-y-2 rounded-[3px] border border-red-700 bg-cat-card p-4 text-sm text-cat-ink">
            <p>{RESTING_MESSAGE}</p>
            <div className="flex gap-2">
              <button type="button" onClick={imp.retry} className={primaryBtn}>
                Try again
              </button>
              <button type="button" onClick={imp.enterByHand} className={secondaryBtn}>
                Enter by hand
              </button>
            </div>
          </section>
        ) : null}
        {state.stage === "manual-entry" ? <ManualEntryForm catalogue={cat.catalogue} onSubmit={submitManual} /> : null}
        <MailboxCard />
        <section aria-labelledby="your-say" className="flex flex-col gap-[7px] leading-[1.4] text-cat-muted">
          <h2 id="your-say" className="font-typewriter text-xs font-bold">
            YOUR RECORDS, YOUR SAY
          </h2>
          <p className="text-[13px]">
            Accept adds it. Reject dismisses it. Not keeping records a purchase without adding an owned item.
          </p>
        </section>
      </main>
      <SiteFooter />
      {showToast ? (
        <div
          role="status"
          data-testid="filed-confirmation"
          className="fixed bottom-6 right-6 z-20 flex max-w-sm items-start gap-3 rounded-[4px] border border-cat-green bg-cat-card p-4 text-sm text-cat-ink shadow-[0_4px_8px_rgba(38,20,10,0.3)]"
        >
          <span aria-hidden="true" className="font-bold text-cat-green">✓</span>
          <p className="flex-1">{toastParts.join(" ")}</p>
          <button
            type="button"
            onClick={() => setDismissedToast(toastKey)}
            className="rounded-[3px] border border-cat-field px-2 py-1 text-xs font-bold"
          >
            Dismiss
          </button>
        </div>
      ) : null}
    </div>
  );
}
