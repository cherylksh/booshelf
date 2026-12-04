"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { UseCatalogue } from "../catalogue/useCatalogue";
import type { CatalogueStorageError, Source } from "../catalogue/types";
import { fileProposal, type FilingBlockReason, type FilingOptions } from "./filing";
import { matchExistingCategory } from "./category-options";
import { fingerprint } from "./fingerprint";
import {
  proposalsFromExtractionResponse,
  type ExtractionFailureReason,
  type Proposal,
} from "./proposal";
import {
  applyProposalEdit,
  EDITABLE_FIELDS,
  type ProposalFieldName,
} from "./proposal-view";

/** Maximum accepted receipt length (Requirement 1.4). */
export const MAX_RECEIPT_CHARS = 20_000;

/** The only failure text ever shown to the user (Requirements 9.2, 9.6). */
export const RESTING_MESSAGE = "The librarian is resting, try again later";

export type ReceiptImportStage =
  | "idle"
  | "saving"
  | "duplicate-warning"
  | "extracting"
  | "reviewing"
  | "failed"
  | "manual-entry";

export interface ReceiptImportState {
  stage: ReceiptImportStage;
  /** Text awaiting its Source (stage "saving") or a duplicate decision. */
  pendingText?: string;
  /** The saved Receipt_Source; present from "extracting" onward and reused by retry. */
  source?: Source;
  /** Set when stage === "duplicate-warning". */
  duplicateOf?: Source;
  proposals: Proposal[];
  failureReason?: ExtractionFailureReason;
  /** Set when a submission was rejected; stage stays as it was. */
  inputError?: "empty" | "too-long";
}

export type ReceiptImportEvent =
  | {
      type: "submit";
      text: string;
      /** Sources currently in the catalogue; only type "receipt" is compared. */
      existingSources: readonly Source[];
    }
  | { type: "confirm-duplicate-import" }
  | { type: "cancel-duplicate" }
  /** Dispatched by the hook once the Receipt_Source is stored. */
  | { type: "source-saved"; source: Source }
  /** Dispatched by the hook when storing the Receipt_Source failed; nothing was saved. */
  | { type: "source-save-failed" }
  | { type: "retry" }
  | { type: "enter-by-hand" }
  /** Start a fresh receipt once every proposal has a decision. */
  | { type: "start-over" }
  | { type: "edit-field"; proposalId: string; field: string; value: unknown }
  | {
      type: "decide";
      proposalId: string;
      decision: "accept" | "reject" | "not-keeping";
    }
  | {
      type: "extraction-result";
      result: { proposals: Proposal[] } | { failure: ExtractionFailureReason };
    };

export const initialReceiptImportState: ReceiptImportState = {
  stage: "idle",
  proposals: [],
};

const FAILURE_REASONS: readonly ExtractionFailureReason[] = [
  "network",
  "timeout",
  "quota",
  "schema-mismatch",
  "no-products",
];

/**
 * Maps any internal error to a failure reason. Reads only a fixed set of
 * discriminators and never returns or retains error text, status codes or
 * class names.
 */
export function toExtractionFailureReason(error: unknown): ExtractionFailureReason {
  if (typeof error === "string") {
    return (FAILURE_REASONS as readonly string[]).includes(error)
      ? (error as ExtractionFailureReason)
      : "network";
  }
  if (typeof error === "object" && error !== null) {
    const e = error as { name?: unknown; error?: unknown; reason?: unknown; status?: unknown };
    for (const tag of [e.reason, e.error]) {
      if (typeof tag === "string") {
        if ((FAILURE_REASONS as readonly string[]).includes(tag)) {
          return tag as ExtractionFailureReason;
        }
        if (tag === "upstream") return "network";
      }
    }
    if (e.name === "TimeoutError" || e.name === "AbortError") return "timeout";
    if (e.name === "ZodError") return "schema-mismatch";
    if (e.status === 429) return "quota";
    if (e.status === 504 || e.status === 408) return "timeout";
  }
  return "network";
}

/** The user-facing message for any failure reason: always the fixed text. */
export function failureMessage(_reason?: ExtractionFailureReason): string {
  return RESTING_MESSAGE;
}

function mapProposal(
  state: ReceiptImportState,
  proposalId: string,
  fn: (p: Proposal) => Proposal,
): ReceiptImportState {
  if (!state.proposals.some((p) => p.proposalId === proposalId)) return state;
  return {
    ...state,
    proposals: state.proposals.map((p) => (p.proposalId === proposalId ? fn(p) : p)),
  };
}

/** Pure reducer for the receipt import state machine. No I/O. */
export function reduceReceiptImport(
  state: ReceiptImportState,
  event: ReceiptImportEvent,
): ReceiptImportState {
  switch (event.type) {
    case "submit": {
      if (
        state.stage === "saving" ||
        state.stage === "extracting" ||
        state.stage === "duplicate-warning"
      ) {
        return state;
      }
      if (event.text.trim() === "") return { ...state, inputError: "empty" };
      if (event.text.length > MAX_RECEIPT_CHARS) return { ...state, inputError: "too-long" };

      const fp = fingerprint(event.text);
      const match = event.existingSources.find(
        (s) => s.type === "receipt" && fingerprint(s.text ?? "") === fp,
      );
      if (match) {
        return {
          stage: "duplicate-warning",
          pendingText: event.text,
          duplicateOf: match,
          proposals: [],
        };
      }
      return { stage: "saving", pendingText: event.text, proposals: [] };
    }

    case "confirm-duplicate-import":
      if (state.stage !== "duplicate-warning" || state.pendingText === undefined) return state;
      // Bypass applies to this submission only: nothing is remembered.
      return { stage: "saving", pendingText: state.pendingText, proposals: [] };

    case "cancel-duplicate":
      if (state.stage !== "duplicate-warning") return state;
      return initialReceiptImportState;

    case "source-saved":
      if (state.stage !== "saving") return state;
      return { stage: "extracting", source: event.source, proposals: [] };

    case "source-save-failed":
      if (state.stage !== "saving") return state;
      return initialReceiptImportState;

    case "retry":
      // Reuses the existing Source; never goes through "saving".
      if (state.stage !== "failed" || !state.source) return state;
      return { stage: "extracting", source: state.source, proposals: [] };

    case "enter-by-hand":
      if ((state.stage !== "failed" && state.stage !== "reviewing") || !state.source) {
        return state;
      }
      return { ...state, stage: "manual-entry" };

    case "start-over":
      if (state.stage !== "reviewing" || state.proposals.some((p) => p.decision === undefined)) return state;
      return initialReceiptImportState;
    case "extraction-result": {
      if (state.stage !== "extracting") return state;
      if ("failure" in event.result) {
        return { ...state, stage: "failed", proposals: [], failureReason: event.result.failure };
      }
      if (event.result.proposals.length === 0) {
        return { ...state, stage: "failed", proposals: [], failureReason: "no-products" };
      }
      return { ...state, stage: "reviewing", proposals: event.result.proposals };
    }

    case "edit-field": {
      if (state.stage !== "reviewing") return state;
      if (!(EDITABLE_FIELDS as readonly string[]).includes(event.field)) return state;
      const v = event.value;
      if (typeof v !== "string" && typeof v !== "number") return state;
      return mapProposal(state, event.proposalId, (p) =>
        applyProposalEdit(p, event.field as ProposalFieldName, v),
      );
    }

    case "decide":
      if (state.stage !== "reviewing") return state;
      return mapProposal(state, event.proposalId, (p) => ({ ...p, decision: event.decision }));
  }
}

// ---------------------------------------------------------------------------
// React hook: wraps the reducer and performs the I/O.
// ---------------------------------------------------------------------------

export interface FilingBlocked {
  proposalId: string;
  reason: FilingBlockReason;
}

export interface UseReceiptImport {
  state: ReceiptImportState;
  /** Call numbers created by filings in this session, in creation order (Requirement 11.6). */
  createdCallNumbers: string[];
  /** Set when a store write failed; the Proposal stays available (Requirement 11.5). */
  storeError: CatalogueStorageError | null;
  /** Set when filing was blocked before any write (invalid quantity, confirmation needed, ...). */
  filingBlocked: FilingBlocked | null;
  submit: (text: string) => void;
  confirmDuplicateImport: () => void;
  cancelDuplicate: () => void;
  retry: () => void;
  enterByHand: () => void;
  startOver: () => void;
  editField: (proposalId: string, field: string, value: unknown) => void;
  decide: (
    proposalId: string,
    decision: "accept" | "reject" | "not-keeping",
    options?: FilingOptions,
  ) => Promise<void>;
  dismissStoreError: () => void;
}

/**
 * Orchestrates the receipt import: saves the Source before any network call,
 * calls /api/extract, and files Proposals through the shared catalogue state.
 * The caller passes its `useCatalogue()` result so new units appear in the
 * Drawer_View without a reload.
 *
 * Requirements: 2.1, 3.1, 5.3, 5.4, 9.1, 9.4, 11.1, 11.4, 11.5, 11.6
 */
export function useReceiptImport(cat: UseCatalogue): UseReceiptImport {
  const [state, dispatch] = useReducer(reduceReceiptImport, initialReceiptImportState);
  const [createdCallNumbers, setCreatedCallNumbers] = useState<string[]>([]);
  const [storeError, setStoreError] = useState<CatalogueStorageError | null>(null);
  const [filingBlocked, setFilingBlocked] = useState<FilingBlocked | null>(null);

  // Always-current handles for effects and callbacks.
  const catRef = useRef(cat);
  catRef.current = cat;
  const stateRef = useRef(state);
  stateRef.current = state;

  // Guards against double effect runs (React strict mode) issuing a second write or request.
  const savingRef = useRef(false);
  const extractingRef = useRef(false);

  // Stage "saving": store the Source first, then hand it to the reducer.
  useEffect(() => {
    if (state.stage !== "saving" || state.pendingText === undefined || savingRef.current) return;
    savingRef.current = true;
    const text = state.pendingText;
    void (async () => {
      try {
        const source = await catRef.current.saveReceiptSource(text);
        dispatch({ type: "source-saved", source });
      } catch {
        dispatch({ type: "source-save-failed" });
      } finally {
        savingRef.current = false;
      }
    })();
  }, [state.stage, state.pendingText]);

  // Stage "extracting": one request per attempt; every failure becomes a reason.
  useEffect(() => {
    if (state.stage !== "extracting" || !state.source || extractingRef.current) return;
    extractingRef.current = true;
    const source = state.source;
    void (async () => {
      let result: { proposals: Proposal[] } | { failure: ExtractionFailureReason };
      try {
        const response = await fetch("/api/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: source.text }),
        });
        const body: unknown = await response.json().catch(() => undefined);
        if (!response.ok) {
          const tag = typeof body === "object" && body !== null ? (body as { error?: unknown }).error : undefined;
          result = { failure: toExtractionFailureReason({ error: tag, status: response.status }) };
        } else {
          result = proposalsFromExtractionResponse(body, source.sourceId);
          const known = catRef.current.catalogue;
          if ("proposals" in result && known) {
            // Prefer an existing category over a new spelling; flag the change as inferred.
            result = {
              proposals: result.proposals.map((p) => {
                const fit = matchExistingCategory(known, p.category.value);
                return fit && fit !== p.category.value
                  ? { ...p, category: { ...p.category, value: fit, provenance: "inferred" as const } }
                  : p;
              }),
            };
          }
        }
      } catch (error) {
        result = { failure: toExtractionFailureReason(error) };
      } finally {
        extractingRef.current = false;
      }
      dispatch({ type: "extraction-result", result });
    })();
  }, [state.stage, state.source]);

  const decide = useCallback<UseReceiptImport["decide"]>(async (proposalId, decision, options) => {
    const proposal = stateRef.current.proposals.find((p) => p.proposalId === proposalId);
    if (!proposal || proposal.decision !== undefined) return;
    setFilingBlocked(null);
    setStoreError(null);

    const result = await fileProposal(
      {
        addItemFromExtraction: (input, sourceId) => catRef.current.addItemFromExtraction(input, sourceId),
        addSiblingUnit: (productId, input, sourceId) =>
          catRef.current.addSiblingUnit(productId, input, sourceId),
      },
      proposal,
      decision,
      options,
    );

    if (result.callNumbers.length > 0) {
      setCreatedCallNumbers((prev) => [...prev, ...result.callNumbers]);
    }
    if (result.status === "blocked") {
      setFilingBlocked({ proposalId, reason: result.reason });
    } else if (result.status === "failed") {
      // Proposal stays undecided and available for another attempt.
      const err = result.error;
      setStoreError(
        err instanceof Error && err.name === "CatalogueStorageError"
          ? (err as CatalogueStorageError)
          : catRef.current.storageError,
      );
    } else {
      dispatch({ type: "decide", proposalId, decision });
    }
  }, []);

  return {
    state,
    createdCallNumbers,
    storeError: storeError ?? cat.storageError,
    filingBlocked,
    submit: useCallback(
      (text: string) =>
        dispatch({
          type: "submit",
          text,
          existingSources: Object.values(catRef.current.catalogue?.sources ?? {}),
        }),
      [],
    ),
    confirmDuplicateImport: useCallback(() => dispatch({ type: "confirm-duplicate-import" }), []),
    cancelDuplicate: useCallback(() => dispatch({ type: "cancel-duplicate" }), []),
    retry: useCallback(() => dispatch({ type: "retry" }), []),
    enterByHand: useCallback(() => dispatch({ type: "enter-by-hand" }), []),
    startOver: useCallback(() => dispatch({ type: "start-over" }), []),
    editField: useCallback(
      (proposalId: string, field: string, value: unknown) =>
        dispatch({ type: "edit-field", proposalId, field, value }),
      [],
    ),
    decide,
    dismissStoreError: useCallback(() => {
      setStoreError(null);
      catRef.current.dismissStorageError();
    }, []),
  };
}
