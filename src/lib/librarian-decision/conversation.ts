"use client";

/**
 * Conversation state machine for the Ask_Screen.
 *
 * `reduceConversation` is pure and does not touch React. The module imports
 * React only for `useLibrarianConversation()` (at the end of the file), which
 * wraps the reducer; importing the module in a node test is safe because
 * nothing React-related runs until the hook is called, the same as
 * `receipt-import/pipeline.ts`.
 *
 * Design decision: the `ask` event carries `candidateFacts` as well as `need`.
 * The hook reads the live Catalogue, builds the Candidate_Set and
 * `candidateFacts` (I/O), and then dispatches one `ask` event holding both, so
 * the reducer stays synchronous and `activeNeed` is captured atomically with
 * the Need turn. A separate "set facts" event would leave a window where a Need
 * exists without its facts.
 *
 * Confirm/dismiss: the hook calls `store.confirmEdit` and dispatches
 * `confirm-update` only after the store accepted the write. On store rejection
 * it dispatches nothing, so `pendingProposedUpdate` stays available. The
 * reducer itself never writes to the Catalogue.
 *
 * Retry: `retry` moves a failed Conversation back to "asking" without adding or
 * removing a turn. The hook resubmits the most recent Need (no stored context)
 * or the most recent reply (stored context present), reusing `activeNeed`.
 *
 * Requirements: 1.3, 1.4, 1.6, 4.4, 4.5, 9.5, 10.3, 10.5, 10.7
 */
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { UseCatalogue } from "../catalogue/useCatalogue";
import type { Catalogue, EditableField } from "../catalogue/types";
import { buildCandidateFacts, buildCandidateSet, type CandidateFact } from "./candidates";
import { validateContextPackage, type ContextPackage } from "./context-package";
import type { DecisionFailureReason } from "./decision-service";
import { isDisplayableProposedUpdate } from "./proposed-update";
import {
  enforceCareOptions,
  enforceCitations,
  parseRecommendation,
  sourceFromCatalogue,
  type ProposedUpdate,
  type Recommendation,
} from "./recommendation";

export const MAX_NEED_LENGTH = 1000;

export type ConversationTurn =
  | { kind: "need"; text: string }
  | { kind: "recommendation"; recommendation: Recommendation; context: ContextPackage }
  | { kind: "clarifying-question"; question: string }
  | { kind: "reply"; text: string }
  | { kind: "decision-failure"; reason: DecisionFailureReason };

export interface ConversationState {
  stage: "idle" | "asking" | "awaiting-reply" | "failed";
  turns: ConversationTurn[];
  /** Captured when a Need is submitted; reused unchanged for every reply to that Need. */
  activeNeed?: {
    need: string;
    candidateFacts: CandidateFact[];
    context?: ContextPackage; // set once the Librarian has succeeded
  };
  pendingProposedUpdate?: ProposedUpdate;
  inputError?: "empty" | "too-long";
}

export type ConversationEvent =
  | { type: "ask"; need: string; candidateFacts: CandidateFact[] }
  | { type: "reply"; text: string }
  | {
      type: "decision-result";
      result:
        | { recommendation: Recommendation; context: ContextPackage }
        | { failure: DecisionFailureReason };
    }
  | { type: "confirm-update" }
  | { type: "dismiss-update" }
  | { type: "retry" };

export const initialConversationState: ConversationState = { stage: "idle", turns: [] };

/** Pure: why `text` cannot be submitted as a Need or reply, or null if it can. Requirements 1.3, 1.4. */
export function validateConversationText(text: string): "empty" | "too-long" | null {
  if (text.trim().length === 0) return "empty";
  if (text.length > MAX_NEED_LENGTH) return "too-long";
  return null;
}

/** Pure reducer: the Conversation state machine Requirements 1, 4, 9, 10 describe. No I/O. */
export function reduceConversation(
  state: ConversationState,
  event: ConversationEvent,
): ConversationState {
  switch (event.type) {
    case "ask": {
      const error = validateConversationText(event.need);
      if (error) return { ...state, inputError: error };
      if (state.stage === "asking") return state; // one request in flight at a time
      const { inputError: _drop, ...rest } = state;
      return {
        ...rest,
        stage: "asking",
        turns: [...state.turns, { kind: "need", text: event.need }],
        activeNeed: { need: event.need, candidateFacts: event.candidateFacts },
        pendingProposedUpdate: undefined,
      };
    }

    case "reply": {
      const error = validateConversationText(event.text);
      if (error) return { ...state, inputError: error };
      if (state.stage !== "awaiting-reply" || !state.activeNeed) return state;
      const { inputError: _drop, ...rest } = state;
      return {
        ...rest,
        stage: "asking",
        turns: [...state.turns, { kind: "reply", text: event.text }],
        // activeNeed (candidateFacts and context) deliberately unchanged (Requirement 9.5).
        pendingProposedUpdate: undefined,
      };
    }

    case "decision-result": {
      if (state.stage !== "asking") return state;
      const { result } = event;
      if ("failure" in result) {
        return {
          ...state,
          stage: "failed",
          turns: [...state.turns, { kind: "decision-failure", reason: result.failure }],
          pendingProposedUpdate: undefined,
        };
      }
      const { recommendation, context } = result;
      const turns: ConversationTurn[] = [
        ...state.turns,
        { kind: "recommendation", recommendation, context },
      ];
      if (recommendation.clarifyingQuestion) {
        turns.push({ kind: "clarifying-question", question: recommendation.clarifyingQuestion });
      }
      const activeNeed = state.activeNeed
        ? { ...state.activeNeed, context: state.activeNeed.context ?? context }
        : state.activeNeed;
      return {
        ...state,
        stage: recommendation.clarifyingQuestion ? "awaiting-reply" : "idle",
        turns,
        activeNeed,
        pendingProposedUpdate: recommendation.proposedUpdate,
      };
    }

    case "confirm-update":
    case "dismiss-update":
      // The hook performs the write (confirm) before dispatching; either way the
      // pending update is no longer offered. Turns and activeNeed are untouched.
      if (!state.pendingProposedUpdate) return state;
      return { ...state, pendingProposedUpdate: undefined };

    case "retry":
      if (state.stage !== "failed" || !state.activeNeed) return state;
      return { ...state, stage: "asking" };
  }
}

// ---------------------------------------------------------------------------
// Pure helpers used by the hook.
// ---------------------------------------------------------------------------

const FAILURE_REASONS: readonly DecisionFailureReason[] = [
  "network",
  "timeout",
  "quota",
  "schema-mismatch",
  "no-valid-citation",
  "invalid-request",
];

/** Maps any error or response tag to a fixed reason; never keeps error text, status or class name. */
export function toDecisionFailureReason(error: unknown): DecisionFailureReason {
  if (typeof error === "string") {
    return (FAILURE_REASONS as readonly string[]).includes(error)
      ? (error as DecisionFailureReason)
      : "network";
  }
  if (typeof error === "object" && error !== null) {
    const e = error as { name?: unknown; error?: unknown; status?: unknown };
    if (typeof e.error === "string") {
      if ((FAILURE_REASONS as readonly string[]).includes(e.error)) {
        return e.error as DecisionFailureReason;
      }
      if (e.error === "upstream") return "network";
      if (e.error === "invalid_request") return "invalid-request";
    }
    if (e.name === "TimeoutError" || e.name === "AbortError") return "timeout";
    if (e.status === 429) return "quota";
    if (e.status === 504 || e.status === 408) return "timeout";
  }
  return "network";
}

/**
 * Pure: validates the /api/ask success body and re-checks it against the live
 * Catalogue. Citations that no longer hold are dropped; if none is left for an
 * outcome that needs one the result is a `no-valid-citation` failure
 * (Requirements 6.7, 6.8). A Proposed_Update that is not displayable against
 * the live Catalogue is removed (Requirement 10.6).
 */
export function finalizeDecision(
  cat: Catalogue,
  body: unknown,
): { recommendation: Recommendation; context: ContextPackage } | { failure: DecisionFailureReason } {
  const raw = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const context = validateContextPackage(raw.context);
  if ("failure" in context) return { failure: "schema-mismatch" };
  const parsed = parseRecommendation(raw.recommendation);
  if ("failure" in parsed) return { failure: "schema-mismatch" };

  const source = sourceFromCatalogue(cat);
  const cited = enforceCitations(source, context, parsed);
  if ("failure" in cited) return { failure: "no-valid-citation" };
  const checked = enforceCareOptions(source, cited);

  const { proposedUpdate, ...rest } = checked;
  const recommendation: Recommendation =
    proposedUpdate && isDisplayableProposedUpdate(cat, proposedUpdate)
      ? { ...rest, proposedUpdate }
      : rest;
  return { recommendation, context };
}

/** Shown when the Catalogue_Store rejects a confirmed Proposed_Update (Requirement 10.4). */
export const UPDATE_NOT_SAVED_MESSAGE = "update could not be saved";

// ---------------------------------------------------------------------------
// React hook: wraps the reducer and performs the I/O.
// ---------------------------------------------------------------------------

export interface UseLibrarianConversation {
  state: ConversationState;
  /** Set when a confirmed Proposed_Update was rejected by the store; the update stays available. */
  updateError: string | null;
  ask: (need: string) => void;
  reply: (text: string) => void;
  retry: () => void;
  confirmUpdate: () => Promise<void>;
  dismissUpdate: () => void;
}

/**
 * Orchestrates the Ask_Screen: reads the live Catalogue, builds the
 * Candidate_Set and candidateFacts for a Need, calls /api/ask, and re-checks
 * every Recommendation against the live Catalogue. A reply resends the stored
 * candidateFacts and Context_Package without rebuilding the Candidate_Set.
 * The Catalogue is written only by `confirmUpdate`, through `confirmEdit`.
 * The caller passes its `useCatalogue()` result, as for `useReceiptImport`.
 *
 * Requirements: 1.2, 2.1, 2.4, 6.7, 6.8, 9.5, 10.4, 10.6, 10.8, 11.2, 11.3
 */
export function useLibrarianConversation(cat: UseCatalogue): UseLibrarianConversation {
  const [state, dispatch] = useReducer(reduceConversation, initialConversationState);
  const [updateError, setUpdateError] = useState<string | null>(null);

  const catRef = useRef(cat);
  catRef.current = cat;
  const stateRef = useRef(state);
  stateRef.current = state;
  const requestingRef = useRef(false);

  // Stage "asking": one request per attempt; every failure becomes a reason.
  useEffect(() => {
    const current = stateRef.current;
    if (state.stage !== "asking" || !current.activeNeed || requestingRef.current) return;
    requestingRef.current = true;
    const { need, candidateFacts, context } = current.activeNeed;
    const lastReply = [...current.turns].reverse().find((t) => t.kind === "reply");
    void (async () => {
      let result: ReturnType<typeof finalizeDecision>;
      try {
        const payload: Record<string, unknown> = { need, candidateFacts };
        if (context && lastReply && lastReply.kind === "reply") {
          payload.priorContext = context;
          payload.reply = lastReply.text;
        }
        const response = await fetch("/api/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const body: unknown = await response.json().catch(() => undefined);
        if (!response.ok) {
          const b = typeof body === "object" && body !== null ? (body as { error?: unknown; reason?: unknown }) : {};
          // Prefer the specific reason; toDecisionFailureReason maps unknown values to "network".
          const tag = typeof b.reason === "string" && (FAILURE_REASONS as readonly string[]).includes(b.reason) ? b.reason : b.error;
          result = { failure: toDecisionFailureReason({ error: tag, status: response.status }) };
        } else {
          // Read the Catalogue after the response so edits made meanwhile are honoured.
          const live = catRef.current.catalogue;
          result = live ? finalizeDecision(live, body) : { failure: "network" };
        }
      } catch (error) {
        result = { failure: toDecisionFailureReason(error) };
      } finally {
        requestingRef.current = false;
      }
      dispatch({ type: "decision-result", result });
    })();
  }, [state.stage, state.turns.length]);

  const ask = useCallback((need: string) => {
    if (stateRef.current.stage === "asking") return;
    const live = catRef.current.catalogue;
    if (validateConversationText(need) !== null || !live) {
      // Invalid text is rejected by the reducer; no Catalogue read or request happens.
      if (validateConversationText(need) !== null) {
        dispatch({ type: "ask", need, candidateFacts: [] });
      }
      return;
    }
    setUpdateError(null);
    const candidateFacts = buildCandidateFacts(live, buildCandidateSet(live, need));
    dispatch({ type: "ask", need, candidateFacts });
  }, []);

  const reply = useCallback((text: string) => {
    setUpdateError(null);
    dispatch({ type: "reply", text });
  }, []);

  const confirmUpdate = useCallback(async () => {
    const update = stateRef.current.pendingProposedUpdate;
    if (!update) return;
    setUpdateError(null);
    const live = catRef.current.catalogue;
    if (!live || !isDisplayableProposedUpdate(live, update)) {
      setUpdateError(UPDATE_NOT_SAVED_MESSAGE);
      return;
    }
    try {
      await catRef.current.confirmEdit(update.itemId, update.field as EditableField, update.proposedValue);
    } catch {
      // Rejected by the store: keep the Proposed_Update available.
      setUpdateError(UPDATE_NOT_SAVED_MESSAGE);
      return;
    }
    dispatch({ type: "confirm-update" });
  }, []);

  return {
    state,
    updateError,
    ask,
    reply,
    retry: useCallback(() => dispatch({ type: "retry" }), []),
    confirmUpdate,
    dismissUpdate: useCallback(() => {
      setUpdateError(null);
      dispatch({ type: "dismiss-update" });
    }, []),
  };
}
