"use client";

import { useId, useState } from "react";
import type { Catalogue, Source } from "../lib/catalogue/types";
import { CategoryPicker } from "./CategoryPicker";
import type { Proposal } from "../lib/receipt-import/proposal";
import {
  describeProposal,
  REVIEW_FIELDS,
  type FieldView,
  type ProposalFieldName,
} from "../lib/receipt-import/proposal-view";
import { isValidQuantity, QUANTITY_CONFIRM_THRESHOLD } from "../lib/receipt-import/quantity";
import type { FilingDecision, FilingOptions } from "../lib/receipt-import/filing";

const FIELD_LABEL: Record<ProposalFieldName, string> = {
  name: "Product name",
  category: "Category",
  quantity: "Quantity",
  price: "Price",
  purchaseDate: "Purchase date",
  store: "Store",
  ownerLabel: "Owner",
  location: "Location",
};

const EMPTY_CATALOGUE: Catalogue = { items: [], products: {}, sources: {} };

const PROVENANCE_LABEL = {
  extracted: "Read from receipt",
  inferred: "Inferred",
  confirmed: "Confirmed by you",
} as const;

export interface ProposalCardProps {
  proposal: Proposal;
  /** Source of category options; null while the catalogue is still loading. */
  catalogue: Catalogue | null;
  /** The saved Receipt_Source this Proposal came from. */
  source: Source;
  /** Called with the new value; the parent applies it (promoting the field to confirmed). */
  onEdit: (proposalId: string, field: ProposalFieldName, value: string | number) => void;
  /** Called for accept, reject and not-keeping. `options` carries the >50 confirmation. */
  onDecide: (proposalId: string, decision: FilingDecision, options?: FilingOptions) => void;
  /** Plain-language message when the last attempt could not be filed (Requirement 11.5). */
  errorMessage?: string;
  /** Disables the controls while a filing is in progress. */
  busy?: boolean;
}

/**
 * Review card for one unsaved Proposal. Presentational: all state changes go
 * through `onEdit` / `onDecide`.
 *
 * Requirements: 4.1-4.5, 5.1, 6.1-6.3, 7.4, 7.5
 */
export function ProposalCard({ proposal, catalogue, source, onEdit, onDecide, errorMessage, busy = false }: ProposalCardProps) {
  const view = describeProposal(proposal, source);
  const baseId = useId();
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState<Partial<Record<ProposalFieldName, string>>>({});
  const [pending, setPending] = useState<Exclude<FilingDecision, "reject"> | null>(null);
  const [showSource, setShowSource] = useState(false);

  const quantity = proposal.quantity.value;
  const quantityOk = isValidQuantity(quantity);
  const needsConfirm = quantityOk && quantity > QUANTITY_CONFIRM_THRESHOLD;
  const ownerView = view.fields.find((f) => f.field === "ownerLabel");
  const location = proposal.location?.value ?? "";
  const sourceId = `${baseId}-source`;

  function startEdit() {
    const initial: Partial<Record<ProposalFieldName, string>> = {};
    for (const f of view.fields) {
      if (f.field !== "category" && (REVIEW_FIELDS as readonly string[]).includes(f.field)) {
        initial[f.field] = String(f.value);
      }
    }
    setDrafts(initial);
    setEditing(true);
  }

  function saveEdits() {
    for (const f of view.fields) {
      const draft = drafts[f.field];
      if (draft === undefined || draft === String(f.value)) continue;
      const numeric = f.field === "quantity" || f.field === "price";
      onEdit(proposal.proposalId, f.field, numeric ? Number(draft) : draft);
    }
    setEditing(false);
  }

  function decide(decision: Exclude<FilingDecision, "reject">) {
    if (needsConfirm) {
      setPending(decision);
      return;
    }
    onDecide(proposal.proposalId, decision);
  }

  function renderRow(f: FieldView) {
    const inputId = `${baseId}-${f.field}`;
    const isCategory = f.field === "category";
    const isReviewField = !isCategory && (REVIEW_FIELDS as readonly string[]).includes(f.field);
    return (
      <div key={f.field} className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <dt className="w-32 uppercase tracking-wide text-stone-600">
          <label htmlFor={isCategory || (editing && isReviewField) ? inputId : undefined}>{FIELD_LABEL[f.field]}</label>
        </dt>
        <dd className="flex flex-wrap items-baseline gap-2 text-stone-900">
          {isCategory ? (
            <div className="min-w-48" data-testid="value-category">
              <CategoryPicker
                id={inputId}
                catalogue={catalogue ?? EMPTY_CATALOGUE}
                value={String(f.value)}
                disabled={busy}
                onChange={(category) => onEdit(proposal.proposalId, "category", category)}
              />
            </div>
          ) : editing && isReviewField ? (
            <input
              id={inputId}
              type={f.field === "quantity" || f.field === "price" ? "number" : "text"}
              value={drafts[f.field] ?? ""}
              onChange={(e) => setDrafts((d) => ({ ...d, [f.field]: e.target.value }))}
              className="border border-stone-500 bg-white p-1 text-stone-900"
            />
          ) : (
            <span data-testid={`value-${f.field}`} className={f.missing ? "italic text-stone-500" : "font-bold"}>
              {f.missing ? "Not found" : String(f.value)}
            </span>
          )}
          <span data-testid={`provenance-${f.field}`} className="text-xs text-stone-600">
            {f.provenance ? `(${PROVENANCE_LABEL[f.provenance]})` : "(No value)"}
          </span>
          {f.uncertaintyMarker ? (
            <span
              data-testid={`uncertain-${f.field}`}
              className="border border-red-700 px-1 text-xs text-red-800"
            >
              <span aria-hidden="true">⚠ </span>
              {f.uncertaintyMarker}
            </span>
          ) : null}
        </dd>
      </div>
    );
  }

  return (
    <article
      aria-label={`Proposal: ${proposal.name.value || "unnamed product"}`}
      className="rounded-sm border border-stone-500 bg-amber-50 p-4 font-mono shadow"
    >
      <dl className="space-y-2 text-sm">
        {view.fields.filter((f) => f.field !== "ownerLabel" && f.field !== "location").map(renderRow)}
      </dl>

      <div className="mt-3 grid gap-3 border-t border-stone-400 pt-3 text-sm sm:grid-cols-2">
        <label className="block text-stone-700">
          <span className="mb-1 block uppercase tracking-wide">Owner</span>
          <select
            value={proposal.ownerLabel.value}
            disabled={busy}
            onChange={(e) => onEdit(proposal.proposalId, "ownerLabel", e.target.value)}
            className="w-full border border-stone-500 bg-white p-2 text-stone-900"
          >
            <option value="personal">Personal</option>
            <option value="shared">Shared</option>
          </select>
          {ownerView?.provenance ? (
            <span data-testid="provenance-ownerLabel" className="text-xs text-stone-600">
              ({PROVENANCE_LABEL[ownerView.provenance]})
            </span>
          ) : null}
        </label>
        <label className="block text-stone-700">
          <span className="mb-1 block uppercase tracking-wide">Location (optional)</span>
          <input
            type="text"
            value={location}
            disabled={busy}
            onChange={(e) => onEdit(proposal.proposalId, "location", e.target.value)}
            placeholder="e.g. kitchen drawer"
            className="w-full border border-stone-500 bg-white p-2 text-stone-900"
          />
        </label>
      </div>

      <div className="mt-3">
        <button
          type="button"
          aria-expanded={showSource}
          aria-controls={sourceId}
          onClick={() => setShowSource((s) => !s)}
          className="text-sm underline"
        >
          {showSource ? "Hide source text" : "Show source text"}
        </button>
        {showSource ? (
          <pre
            id={sourceId}
            data-testid="source-text"
            className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap border border-stone-400 bg-white p-2 text-xs text-stone-900"
          >
            {view.sourceText}
          </pre>
        ) : null}
      </div>

      {!quantityOk ? (
        <p role="alert" className="mt-3 text-sm text-red-800">
          Quantity must be a whole number of 1 or more before this can be filed.
        </p>
      ) : null}
      {errorMessage ? (
        <p role="alert" className="mt-3 text-sm text-red-800">
          {errorMessage}
        </p>
      ) : null}

      {pending ? (
        <div role="alertdialog" aria-label="Confirm large quantity" className="mt-3 border border-red-700 p-3 text-sm">
          <p>
            This will create {quantity} separate cards. Is {quantity} the right quantity?
          </p>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const decision = pending;
                setPending(null);
                onDecide(proposal.proposalId, decision, { confirmLargeQuantity: true });
              }}
              className="border border-stone-900 bg-stone-900 px-3 py-1 text-white"
            >
              Yes, create {quantity} cards
            </button>
            <button type="button" onClick={() => setPending(null)} className="border border-stone-500 px-3 py-1">
              Go back
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap justify-end gap-2 text-sm">
          {editing ? (
            <>
              <button type="button" onClick={() => setEditing(false)} className="border border-stone-500 px-3 py-1">
                Discard edits
              </button>
              <button type="button" onClick={saveEdits} className="border border-stone-500 px-3 py-1">
                Save edits
              </button>
            </>
          ) : (
            <button type="button" disabled={busy} onClick={startEdit} className="border border-stone-500 px-3 py-1">
              Edit
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => onDecide(proposal.proposalId, "reject")}
            className="border border-stone-500 px-3 py-1"
          >
            Reject
          </button>
          <button
            type="button"
            disabled={busy || editing}
            onClick={() => decide("not-keeping")}
            className="border border-stone-500 px-3 py-1"
          >
            Not keeping
          </button>
          <button
            type="button"
            disabled={busy || editing}
            onClick={() => decide("accept")}
            className="border border-stone-900 bg-stone-900 px-3 py-1 text-white"
          >
            Accept
          </button>
        </div>
      )}
    </article>
  );
}
