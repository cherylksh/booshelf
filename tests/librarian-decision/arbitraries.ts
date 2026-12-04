/**
 * fast-check arbitraries for librarian-decision property tests.
 *
 * Requirements: 1.3, 1.4 (Need validation), 2.3 (catalogues around the
 * 200-item cap), 5.1 (Recommendation shape), 10.1 (Proposed_Update shape).
 */
import fc from "fast-check";
import { MatchKindSchema, LookupStatusSchema, type ContextPackage, type MatchedItem, type MatchedFact } from "../../src/lib/librarian-decision/context-package";
import { OutcomeSchema, type Outcome, type ProposedUpdate, type Recommendation } from "../../src/lib/librarian-decision/recommendation";
import type { CandidateFact } from "../../src/lib/librarian-decision/candidates";
import { ProvenanceSchema } from "../../src/lib/catalogue/types";
import {
  arbCatalogue,
  arbEditableField,
  arbItemUnit,
  arbText,
  arbCareUrl,
} from "../catalogue/arbitraries";

// Re-exported so librarian-decision tests have one import site.
export { arbCatalogue, arbItemUnit, arbEditableField };

export const MAX_NEED_LENGTH = 1000;

// ---------------------------------------------------------------------------
// Needs (Requirements 1.3, 1.4)
// ---------------------------------------------------------------------------

/** A valid Need: non-blank, at most 1,000 characters, no surrounding whitespace. */
export const arbNeed: fc.Arbitrary<string> = fc.oneof(
  { weight: 4, arbitrary: arbText },
  {
    weight: 1,
    arbitrary: fc
      .string({ minLength: 1, maxLength: MAX_NEED_LENGTH - 2, unit: fc.constantFrom(..."abcdefg hijk,.?!'0123456789") })
      .map((s) => `a${s}a`),
  },
);

/** Empty or whitespace-only text, which is never a valid Need. */
export const arbWhitespaceOnlyText: fc.Arbitrary<string> = fc.string({
  minLength: 0,
  maxLength: 30,
  unit: fc.constantFrom(" ", "\t", "\n", "\r", "\u00a0", "\u2003"),
});

/** A Need over the 1,000-character limit (1,001 to 1,500 characters). */
export const arbOversizedNeed: fc.Arbitrary<string> = fc
  .string({
    minLength: MAX_NEED_LENGTH - 1,
    maxLength: 1498,
    unit: fc.constantFrom(..."abcdefg hijk"),
  })
  .map((s) => `a${s}a`);

// ---------------------------------------------------------------------------
// Context_Package
// ---------------------------------------------------------------------------

const arbMatchedFact: fc.Arbitrary<MatchedFact> = fc.record({
  field: fc.constantFrom("name", "category", "keywords", "ownerLabel", "status", "condition", "location"),
  value: fc.oneof(arbText, fc.constantFrom("owned", "lent-out", "broken")),
  provenance: fc.constantFrom(...ProvenanceSchema.options),
  sourceId: fc.uuid(),
});

/** A Matched_Item. Pass `itemId` to pin it to an id from a catalogue. */
export function arbMatchedItem(itemId?: fc.Arbitrary<string>): fc.Arbitrary<MatchedItem> {
  return fc.record({
    itemId: itemId ?? fc.uuid(),
    matchKind: fc.constantFrom(...MatchKindSchema.options),
    reason: arbText,
    facts: fc.array(arbMatchedFact, { maxLength: 4 }),
  });
}

export interface ContextPackageOptions {
  /** Draw Matched_Item and Care_Option ids from this pool (when non-empty) instead of random uuids. */
  itemIds?: readonly string[];
  /** Max number of matched items (default 5). */
  maxMatched?: number;
}

/**
 * A schema-valid Context_Package with unique Matched_Item ids. `lookupStatus`
 * agrees with the matches: "matches-found" iff there is at least one, otherwise
 * "no-suitable-match" or "lookup-failed".
 */
export function arbContextPackage(options: ContextPackageOptions = {}): fc.Arbitrary<ContextPackage> {
  const pool = options.itemIds ?? [];
  const idArb: fc.Arbitrary<string> = pool.length > 0 ? fc.constantFrom(...pool) : fc.uuid();
  const maxMatched = options.maxMatched ?? 5;
  return fc
    .record({
      matchedItems: fc.uniqueArray(arbMatchedItem(idArb), {
        maxLength: maxMatched,
        selector: (m) => m.itemId,
      }),
      careOptions: fc.array(fc.record({ itemId: idArb, careLink: arbCareUrl }), { maxLength: 3 }),
      unknowns: fc.array(fc.record({ description: arbText, suggestedQuestion: arbText }), { maxLength: 3 }),
      emptyStatus: fc.constantFrom(...LookupStatusSchema.options.filter((s) => s !== "matches-found")),
    })
    .map(({ matchedItems, careOptions, unknowns, emptyStatus }) => ({
      matchedItems,
      careOptions,
      unknowns,
      lookupStatus: matchedItems.length > 0 ? ("matches-found" as const) : emptyStatus,
    }));
}

// ---------------------------------------------------------------------------
// Proposed_Update and Recommendation
// ---------------------------------------------------------------------------

/**
 * A Proposed_Update naming an item, a field, and both values. The field is an
 * EditableField most of the time and an arbitrary non-empty name otherwise, so
 * filtering tests see both displayable and non-displayable updates.
 */
export function arbProposedUpdate(itemId?: fc.Arbitrary<string>): fc.Arbitrary<ProposedUpdate> {
  return fc.record({
    itemId: itemId ?? fc.uuid(),
    field: fc.oneof({ weight: 4, arbitrary: arbEditableField as fc.Arbitrary<string> }, { weight: 1, arbitrary: arbText }),
    currentValue: arbText,
    proposedValue: arbText,
  });
}

export interface RecommendationOptions {
  /** Draw cited ids from this pool (when non-empty) instead of random uuids. */
  itemIds?: readonly string[];
  /** Restrict the outcome. Default: all four. */
  outcomes?: readonly Outcome[];
}

/**
 * A schema-valid Recommendation. `use-existing` and `care-repair` always carry
 * at least one citation; `check-first` always carries a question. Other
 * outcomes may or may not cite, ask a question, or propose an update, and
 * `care-repair` may or may not list care options.
 */
export function arbRecommendation(options: RecommendationOptions = {}): fc.Arbitrary<Recommendation> {
  const pool = options.itemIds ?? [];
  const idArb: fc.Arbitrary<string> = pool.length > 0 ? fc.constantFrom(...pool) : fc.uuid();
  const outcomes = options.outcomes ?? OutcomeSchema.options;
  const arbCited = (minLength: number) => fc.uniqueArray(idArb, { minLength, maxLength: 4 });

  return fc
    .record({
      outcome: fc.constantFrom(...outcomes),
      explanation: arbText,
      cited: arbCited(1),
      maybeCited: arbCited(0),
      question: arbText,
      withQuestion: fc.boolean(),
      careLinks: fc.array(arbCareUrl, { maxLength: 3 }),
      withCare: fc.boolean(),
      update: arbProposedUpdate(idArb),
      withUpdate: fc.boolean(),
    })
    .map((g): Recommendation => {
      const needsCitation = g.outcome === "use-existing" || g.outcome === "care-repair";
      const citedItemIds = needsCitation ? g.cited : g.maybeCited;
      const rec: Recommendation = { outcome: g.outcome, explanation: g.explanation, citedItemIds };
      if (g.outcome === "check-first" || g.withQuestion) rec.clarifyingQuestion = g.question;
      if (citedItemIds.length > 0 && g.withCare) {
        rec.careOptions = g.careLinks.map((careLink, i) => ({
          itemId: citedItemIds[i % citedItemIds.length],
          careLink,
        }));
      }
      if (g.withUpdate) rec.proposedUpdate = g.update;
      return rec;
    });
}

// ---------------------------------------------------------------------------
// Failures and conversation events
// ---------------------------------------------------------------------------

/**
 * Defined against the literal values because decision-service.ts (task 4.1)
 * does not exist yet. Keep in sync with `DecisionFailureReason`.
 */
export type ArbDecisionFailureReason = "network" | "timeout" | "quota" | "schema-mismatch" | "no-valid-citation" | "invalid-request";

export const arbDecisionFailureReason: fc.Arbitrary<ArbDecisionFailureReason> = fc.constantFrom(
  "network",
  "timeout",
  "quota",
  "schema-mismatch",
  "no-valid-citation",
  "invalid-request",
);

/**
 * Local mirror of `ConversationEvent` from design.md (conversation.ts, task
 * 6.1, does not exist yet). `ask`/`reply` text is deliberately unconstrained
 * (valid, blank and oversized) so reducers are exercised on rejected input.
 */
export type ArbConversationEvent =
  | { type: "ask"; need: string; candidateFacts: CandidateFact[] }
  | { type: "reply"; text: string }
  | {
      type: "decision-result";
      result:
        | { recommendation: Recommendation; context: ContextPackage }
        | { failure: ArbDecisionFailureReason };
    }
  | { type: "confirm-update" }
  | { type: "dismiss-update" }
  | { type: "retry" };

const arbAnyText: fc.Arbitrary<string> = fc.oneof(
  { weight: 4, arbitrary: arbNeed },
  { weight: 1, arbitrary: arbWhitespaceOnlyText },
  { weight: 1, arbitrary: arbOversizedNeed },
);

/** Small wire-form candidate lists for `ask` events (the reducer only stores them). */
export const arbCandidateFacts: fc.Arbitrary<CandidateFact[]> = fc.array(
  fc.record({
    itemId: fc.uuid(),
    callNumber: arbText,
    status: fc.constantFrom("owned", "lent-out", "broken", "gone") as fc.Arbitrary<CandidateFact["status"]>,
    careLinks: fc.array(arbCareUrl, { maxLength: 2 }),
    facts: fc.array(arbMatchedFact, { maxLength: 3 }),
  }),
  { maxLength: 4 },
);

export const arbConversationEvent: fc.Arbitrary<ArbConversationEvent> = fc.oneof(
  fc
    .tuple(arbAnyText, arbCandidateFacts)
    .map(([need, candidateFacts]): ArbConversationEvent => ({ type: "ask", need, candidateFacts })),
  arbAnyText.map((text): ArbConversationEvent => ({ type: "reply", text })),
  fc
    .tuple(arbRecommendation(), arbContextPackage())
    .map(([recommendation, context]): ArbConversationEvent => ({
      type: "decision-result",
      result: { recommendation, context },
    })),
  arbDecisionFailureReason.map(
    (failure): ArbConversationEvent => ({ type: "decision-result", result: { failure } }),
  ),
  fc.constant<ArbConversationEvent>({ type: "confirm-update" }),
  fc.constant<ArbConversationEvent>({ type: "dismiss-update" }),
  fc.constant<ArbConversationEvent>({ type: "retry" }),
);
