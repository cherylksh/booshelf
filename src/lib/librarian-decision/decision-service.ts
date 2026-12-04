import type { LookupStatus } from "./context-package";

/** Fixed vocabulary of Decision_Failure reasons. */
export type DecisionFailureReason =
  | "network"
  | "timeout"
  | "quota"
  | "schema-mismatch"
  | "no-valid-citation"
  | "invalid-request";

/** Each Gemini call (Librarian, Advisor) is aborted after this many milliseconds. */
export const DECISION_TIMEOUT_MS = 30_000;

export const RESTING_MESSAGE = "The librarian is resting, try again later";

const FAILURE_MESSAGES: Record<DecisionFailureReason, string> = {
  network:
    "The librarian couldn't get an answer from the AI service just now. It is often busy for a moment. Please try again.",
  timeout: "The librarian took too long to answer. Try again.",
  quota: "The librarian has hit the AI usage limit for now. Try again later.",
  "schema-mismatch": "The librarian got an answer it could not understand. Try asking again or rephrase.",
  "no-valid-citation":
    "The librarian could not point to an item in your Booshelf that supports an answer. Try describing the item differently.",
  "invalid-request": "The librarian could not read that request. Try rephrasing your question.",
};

/** Pure: fixed per-reason text; never includes upstream text, keys or stack traces. */
export function failureMessage(reason?: DecisionFailureReason): string {
  return (reason && FAILURE_MESSAGES[reason]) || RESTING_MESSAGE;
}

/** Pure: classifies an orchestration outcome into a Lookup_Status (Requirement 4). */
export function classifyOutcome(
  outcome:
    | { ok: true; matchedItemCount: number }
    | { ok: false; reason: DecisionFailureReason },
): LookupStatus {
  if (!outcome.ok) return "lookup-failed";
  return outcome.matchedItemCount > 0 ? "matches-found" : "no-suitable-match";
}
