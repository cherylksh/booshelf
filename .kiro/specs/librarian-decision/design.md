# Design Document

## Overview

librarian-decision turns a plain-language Need into one of four grounded Outcomes — `use-existing`, `care-repair`, `buy`, or `check-first` — by running two separate AI steps (Librarian, then Advisor) over the person's own Catalogue, and never writing to the Catalogue without explicit confirmation. It is a thin orchestration layer on top of `catalogue-core` and reuses `receipt-import`'s server-call conventions wholesale: the same evidence-block prompting pattern, the same fixed-reason failure vocabulary, the same 30-second-timeout/Resting_Message handling, and the same "validate with zod before anything is trusted" discipline. librarian-decision introduces no new persistence layer and no new identity, Fact, or Provenance semantics.

The feature owns four things that are genuinely new:

1. **The Librarian step** — the browser builds the Candidate_Set from the Catalogue (which lives only in the browser's IndexedDB) using `catalogue-core`'s existing candidate/search primitives (no new retrieval infrastructure) and sends it to the server as `candidateFacts`. The server then calls Gemini to select Matched_Items, Care_Options, Unknowns, and Suggested_Questions into a Context_Package. The server never reads the Catalogue.
2. **The Advisor step** — a second, independent Gemini call that reads the Context_Package and the Need and returns a Recommendation: one Outcome, an explanation, Cited_Items, and optionally one Clarifying_Question or one Proposed_Update.
3. **Citation and Care_Link enforcement** — a pure validation/repair pass that guarantees every Cited_Item and every displayed Care_Link in a Recommendation is real, not `gone`, and status-consistent, dropping violations before the Ask_Screen ever sees them. It runs twice: on the server against the `candidateFacts` in the request (the server has no Catalogue), and again in the browser against the live Catalogue immediately before display.
4. **Confirm-gated fact updates from conversation** — Proposed_Updates flow only through `catalogue-core`'s existing `confirmEdit` / `applyConfirmedEdit` path; nothing from a Gemini response ever reaches the Catalogue_Store directly.

librarian-decision does **not** redefine `ItemUnit`, `Product`, `Source`, `Fact`, `Provenance`, `Status`, `OwnerLabel`, `Catalogue`, `CatalogueStore`, `getCandidateItems`, `filterItems`, `applyConfirmedEdit`, or any zod schema in `src/lib/catalogue/types.ts`. It does not re-implement the Extraction_Service's prompting or failure-handling conventions; it reuses the same shapes from `receipt-import` (`ExtractionFailureReason`-style fixed reason codes, the fenced evidence-block pattern, the Resting_Message) under librarian-decision's own `DecisionFailureReason` vocabulary. It makes **no changes to `catalogue-core` or `receipt-import`** — every reuse below is a call into their existing exported functions.

## Architecture

```mermaid
graph TD
    subgraph Browser
        AskScreen[Ask_Screen<br/>src/app/ask/page.tsx]
        ConsultedPanel[ConsultedPanel<br/>src/components/ConsultedPanel.tsx]
        OutcomeBadge[OutcomeBadge<br/>src/components/OutcomeBadge.tsx]
        ProposedUpdateCard[ProposedUpdateCard<br/>src/components/ProposedUpdateCard.tsx]
        Conversation["useLibrarianConversation() hook<br/>src/lib/librarian-decision/conversation.ts"]
        Store["CatalogueStore (reused, unmodified)<br/>src/lib/catalogue/store.ts"]
    end

    subgraph Server
        AskRoute["src/app/api/ask/route.ts"]
        LibrarianService["src/lib/librarian-decision/librarian.ts<br/>(prompt + Gemini call, from candidateFacts)"]
        AdvisorService["src/lib/librarian-decision/advisor.ts<br/>(prompt + Gemini call)"]
        ContextSchema["src/lib/librarian-decision/context-package.ts<br/>(zod schemas)"]
        RecommendationSchema["src/lib/librarian-decision/recommendation.ts<br/>(zod schemas + citation/care-link enforcement)"]
        Gemini[(Gemini Flash-Lite)]
    end

    AskScreen --> Conversation
    Conversation -->|1. read current Catalogue, buildCandidateSet, build candidateFacts| Store
    Conversation -->|2. POST need + candidateFacts, or reply + priorContext + candidateFacts| AskRoute
    AskRoute -->|new Need only| LibrarianService
    LibrarianService -->|prompt| Gemini
    Gemini -->|JSON| LibrarianService
    LibrarianService -->|validate| ContextSchema
    AskRoute --> AdvisorService
    AdvisorService -->|prompt| Gemini
    Gemini -->|JSON| AdvisorService
    AdvisorService -->|validate + drop invalid citations against candidateFacts| RecommendationSchema
    AskRoute -->|Recommendation or Decision_Failure| Conversation
    Conversation -->|3. re-check citations against live Catalogue| Store
    Conversation --> ConsultedPanel
    Conversation --> OutcomeBadge
    Conversation --> ProposedUpdateCard
    ProposedUpdateCard -->|Confirm| Store
```

Only `src/app/api/ask/route.ts` and the server-only modules it imports (`librarian.ts`, `advisor.ts`) ever see the Gemini API key, exactly as `receipt-import`'s `extraction.ts` / `api/extract/route.ts` do today. Everything else — reading the Catalogue, building the Candidate_Set and `candidateFacts`, holding Conversation state, re-checking citations against the live Catalogue, applying a confirmed Proposed_Update — runs in the browser against the same `CatalogueStore` instance the rest of the app uses. The server has no Store access: it sees only what the request carries.

### Request flows

**New Need.** The browser builds the Candidate_Set and `candidateFacts` from the live Catalogue, then the server runs the Librarian and the Advisor, then the browser re-checks citations before display.

```mermaid
sequenceDiagram
    participant U as Person
    participant C as Conversation hook (browser)
    participant S as CatalogueStore (browser)
    participant R as /api/ask (server)
    participant G as Gemini
    U->>C: ask(need)
    C->>S: getCatalogue()
    C->>C: buildCandidateSet, buildCandidateFacts
    C->>R: POST need + candidateFacts
    R->>G: Librarian prompt
    R->>R: validateContextPackage
    R->>G: Advisor prompt
    R->>R: parseRecommendation, enforceCitations/enforceCareOptions vs candidateFacts
    R-->>C: recommendation + context
    C->>S: getCatalogue()
    C->>C: enforceCitations/enforceCareOptions vs live Catalogue
    C-->>U: display (or Resting_Message on failure)
```

**Reply to a Clarifying_Question.** The browser does not rebuild the Candidate_Set and the server does not run the Librarian. The browser resends the `candidateFacts` and Context_Package stored from the original Need, together with the reply. The server runs only the Advisor.

```mermaid
sequenceDiagram
    participant U as Person
    participant C as Conversation hook (browser)
    participant S as CatalogueStore (browser)
    participant R as /api/ask (server)
    participant G as Gemini
    U->>C: reply(text)
    C->>R: POST need + reply + priorContext + stored candidateFacts
    R->>G: Advisor prompt only
    R->>R: parseRecommendation, enforceCitations/enforceCareOptions vs candidateFacts
    R-->>C: recommendation (context unchanged)
    C->>S: getCatalogue()
    C->>C: enforceCitations/enforceCareOptions vs live Catalogue
    C-->>U: append to Conversation
```

### Layering

- **`src/lib/librarian-decision/context-package.ts`** — zod schemas and TypeScript types for `MatchedItem`, `CareOption`, `Unknown`, `SuggestedQuestion`, `LookupStatus`, and `ContextPackage`. Pure types/schemas, no I/O. Exposes `validateContextPackage(raw: unknown): ContextPackage | { failure: "schema-mismatch" }`.
- **`src/lib/librarian-decision/recommendation.ts`** — zod schemas and types for `Outcome`, `CitedItem`, `ClarifyingQuestion`, `ProposedUpdate`, `Recommendation`. Exposes pure `parseRecommendation(raw: unknown): Recommendation | { failure: "schema-mismatch" }` and the citation/care-link enforcement pass described under **Components and Interfaces**. The enforcement functions take a `CitationSource` (a list of item id, status and Care_Links) so the same code runs on the server over `candidateFacts` and in the browser over the live Catalogue.
- **`src/lib/librarian-decision/candidates.ts`** (browser) — pure `buildCandidateSet(cat: Catalogue, need: string): ItemUnit[]` and `buildCandidateFacts(cat, candidates): CandidateFact[]`. `buildCandidateSet` is a thin wrapper that calls `getCandidateItems(cat)` (from `catalogue-core`'s `rules.ts`) and then `filterItems` / a simple relevance ranking (from `catalogue-core`'s `search.ts`) to cap the result at 200, per Requirement 2. No new exclusion or persistence logic — every item that reaches this function already passed catalogue-core's `gone`-exclusion.
- **`src/lib/librarian-decision/librarian.ts`** (server-only) — builds the Librarian's Gemini prompt (Need plus the `candidateFacts`, in a fenced "evidence" block exactly like `receipt-import/extraction.ts`'s `buildEvidenceBlock`), calls the model, parses JSON, and validates it with `validateContextPackage`. Receives `candidateFacts` from the request and never touches the Catalogue. Exposes pure `buildLibrarianRequest(need, candidateFacts)` and an async `runLibrarian(need, candidateFacts)` that is the only function that calls Gemini for this step.
- **`src/lib/librarian-decision/advisor.ts`** (server-only) — builds the Advisor's Gemini prompt (Need, reply history, and the validated Context_Package, again as a fenced evidence block), calls the model, parses JSON, validates with `validateRecommendation`, then applies citation/Care_Link enforcement. Exposes pure `buildAdvisorRequest(need, contextPackage, reply?)` and an async `runAdvisor(need, contextPackage, candidateFacts, reply?)`, which enforces citations and Care_Options against `candidateFacts`, not a Catalogue.
- **`src/lib/librarian-decision/conversation.ts`** — the `useLibrarianConversation()` React hook and its pure reducer `reduceConversation(state, event)`: appends Needs, Recommendations, Clarifying_Questions, and replies to the Conversation in order; stores the `candidateFacts` and Context_Package from the original Need so a reply can reuse them; re-checks every returned Recommendation against the live Catalogue before it is appended; manages Proposed_Update confirm/dismiss; never mutates the Catalogue directly, only through `catalogue-core`'s `confirmEdit`. This is the module most of the browser-side correctness properties target, built the same way `receipt-import/pipeline.ts`'s `reduceReceiptImport` is: a pure, synchronous, React-free transition function wrapped by a hook that performs I/O.
- **UI components** (`src/app/ask/page.tsx`, `src/components/ConsultedPanel.tsx`, `src/components/OutcomeBadge.tsx`, `src/components/ProposedUpdateCard.tsx`) consume the hook; they contain no business logic beyond event wiring and reuse `IndexCard`/`CallNumber` styling already in `src/components/`.
- **`src/app/api/ask/route.ts`** — the only file that imports `librarian.ts` / `advisor.ts`'s Gemini-calling paths; keeps the API key server-side, matching `src/app/api/extract/route.ts`'s existing pattern.

### Reused, unmodified `catalogue-core` surface

| Function | Module | Used for |
|---|---|---|
| `getCandidateItems(cat)` | `src/lib/catalogue/rules.ts` | Excluding `gone` items from the Candidate_Set, in the browser (Requirement 2.2) |
| `filterItems(items, products, query)` | `src/lib/catalogue/search.ts` | Text/field relevance search over product name, category, keywords (Requirement 2.3, 2.5) |
| `applyConfirmedEdit` (via `CatalogueStore.confirmEdit`) | `src/lib/catalogue/rules.ts`, `store.ts` | The only path that writes a confirmed Proposed_Update to a Fact (Requirement 10.4) |
| `EDITABLE_FIELDS` / `EditableFieldSchema` | `src/lib/catalogue/types.ts` | Rejecting a Proposed_Update that names a non-editable Fact (Requirement 10.6) |
| `CatalogueSchema`, `ItemUnitSchema`, `StatusSchema` | `src/lib/catalogue/types.ts` | Validating that a Cited_Item's referenced `ItemUnit`/`Status` is real (Requirement 6) |

librarian-decision calls `CatalogueStore.getCatalogue()` and `CatalogueStore.confirmEdit(...)` — both already public — and adds no new `CatalogueStore` method, unlike `receipt-import`, which needed `saveReceiptSource`/`addSiblingUnit`. No catalogue-core change of any kind is required for this spec.

### Reused `receipt-import` conventions (not modules — the server runtime is separate)

librarian-decision's server code does not import from `src/lib/receipt-import/*` (that module is server-only for a different route and importing it would pull in receipt-extraction-specific types). Instead it **follows the same conventions**, re-implemented in its own module because the fixed vocabularies differ (`ExtractionFailureReason` vs. `DecisionFailureReason`):

- The fenced, labelled "evidence block" pattern from `extraction.ts`'s `buildEvidenceBlock`/`fenceFor`, so Need text, reply text, and Catalogue Facts are always wrapped as untrusted data, never concatenated into the instruction string (Requirement 11.5).
- The `AbortController` 30-second timeout and `{ ok: true, ... } | { ok: false, error: <fixed code> }` outcome shape from `extractReceiptLines` (Requirement 11.4).
- The fixed Resting_Message text and "never leak stack trace / status / class name" discipline from `receipt-import/pipeline.ts`'s `RESTING_MESSAGE` / `failureMessage` (Requirement 11.2).
- The route-level `{ error: "quota" | "timeout" | "upstream" | "invalid_request" }` → HTTP status mapping from `src/app/api/extract/route.ts` (reused as the same four codes, same statuses).

## Components and Interfaces

### Context_Package shape

```typescript
// src/lib/librarian-decision/context-package.ts
import { z } from "zod";
import { ProvenanceSchema } from "../catalogue/types";

export const MatchKindSchema = z.enum(["exact", "alternative"]);
export type MatchKind = z.infer<typeof MatchKindSchema>;

export const LookupStatusSchema = z.enum(["matches-found", "no-suitable-match", "lookup-failed"]);
export type LookupStatus = z.infer<typeof LookupStatusSchema>;

/** One decision-relevant Fact as handed to the Advisor, carrying its own provenance and source. */
export const MatchedFactSchema = z.object({
  field: z.string().min(1),
  value: z.unknown(),
  provenance: ProvenanceSchema,
  sourceId: z.string().min(1),
});

export const MatchedItemSchema = z.object({
  itemId: z.string().min(1),
  matchKind: MatchKindSchema,
  reason: z.string().min(1),
  facts: z.array(MatchedFactSchema),
});
export type MatchedItem = z.infer<typeof MatchedItemSchema>;

export const CareOptionSchema = z.object({
  itemId: z.string().min(1),
  careLink: z.string().min(1),
});
export type CareOption = z.infer<typeof CareOptionSchema>;

export const UnknownSchema = z.object({
  description: z.string().min(1),
  suggestedQuestion: z.string().min(1),
});

export const ContextPackageSchema = z.object({
  matchedItems: z.array(MatchedItemSchema),
  careOptions: z.array(CareOptionSchema),
  unknowns: z.array(UnknownSchema),
  lookupStatus: LookupStatusSchema,
});
export type ContextPackage = z.infer<typeof ContextPackageSchema>;

export type ContextPackageFailure = { failure: "schema-mismatch" };

/** Pure: validates raw Librarian JSON. No I/O. */
export function validateContextPackage(raw: unknown): ContextPackage | ContextPackageFailure {
  const parsed = ContextPackageSchema.safeParse(raw);
  return parsed.success ? parsed.data : { failure: "schema-mismatch" };
}

/** Pure: classifies the Lookup_Status from a validated Librarian result (Requirement 4). */
export function classifyLookupStatus(matchedItems: MatchedItem[]): LookupStatus {
  return matchedItems.length > 0 ? "matches-found" : "no-suitable-match";
}
```

### Candidate set

```typescript
// src/lib/librarian-decision/candidates.ts
import type { Catalogue, ItemUnit } from "../catalogue/types";
import { getCandidateItems } from "../catalogue/rules";
import { filterItems } from "../catalogue/search";

export const MAX_CANDIDATES = 200;

/**
 * Candidate_Set for a Need: catalogue-core's non-"gone" items, ranked by
 * text/field relevance against the Need, capped at MAX_CANDIDATES.
 * Requirements 2.2, 2.3, 2.5.
 */
export function buildCandidateSet(cat: Catalogue, need: string): ItemUnit[] {
  const nonGone = getCandidateItems(cat);
  const ranked = rankByRelevance(nonGone, cat.products, need);
  return ranked.slice(0, MAX_CANDIDATES);
}

/** Pure relevance ranking: matches first (via filterItems), then the remainder, each in catalogue order. */
export function rankByRelevance(
  items: ItemUnit[],
  products: Catalogue["products"],
  need: string,
): ItemUnit[] {
  const matched = new Set(filterItems(items, products, need).map((i) => i.itemId));
  const first = items.filter((i) => matched.has(i.itemId));
  const rest = items.filter((i) => !matched.has(i.itemId));
  return [...first, ...rest];
}
```

`buildCandidateSet` never bypasses `getCandidateItems`, so a `gone` item can never enter the Candidate_Set (Requirement 2.2) without re-deriving catalogue-core's own guarantee. When the catalogue has 200 or fewer non-`gone` items, `rankByRelevance` still returns all of them (just reordered), satisfying Requirement 2.3 without a separate code path.

### Recommendation shape and citation/Care_Link enforcement

```typescript
// src/lib/librarian-decision/recommendation.ts
import { z } from "zod";
import type { Catalogue, Status } from "../catalogue/types";
import type { ContextPackage } from "./context-package";

export const OutcomeSchema = z.enum(["use-existing", "care-repair", "buy", "check-first"]);
export type Outcome = z.infer<typeof OutcomeSchema>;

export const ProposedUpdateSchema = z.object({
  itemId: z.string().min(1),
  field: z.string().min(1),
  currentValue: z.unknown(),
  proposedValue: z.unknown(),
});
export type ProposedUpdate = z.infer<typeof ProposedUpdateSchema>;

export const ClarifyingQuestionSchema = z.string().min(1);

export const RecommendationSchema = z
  .object({
    outcome: OutcomeSchema,
    explanation: z.string().min(1),
    citedItemIds: z.array(z.string().min(1)),
    careOptions: z.array(z.object({ itemId: z.string().min(1), careLink: z.string().min(1) })).optional(),
    clarifyingQuestion: ClarifyingQuestionSchema.optional(),
    proposedUpdate: ProposedUpdateSchema.optional(),
  })
  .superRefine((r, ctx) => {
    if ((r.outcome === "use-existing" || r.outcome === "care-repair") && r.citedItemIds.length === 0) {
      ctx.addIssue({ code: "custom", message: `${r.outcome} requires at least one cited item` });
    }
    if (r.outcome === "check-first" && !r.clarifyingQuestion) {
      ctx.addIssue({ code: "custom", message: "check-first requires a clarifying question" });
    }
  });
export type Recommendation = z.infer<typeof RecommendationSchema>;

export type RecommendationFailure = { failure: "schema-mismatch" | "no-valid-citation" };

/** Pure: validates raw Advisor JSON against the Recommendation schema. No I/O. */
export function parseRecommendation(raw: unknown): Recommendation | { failure: "schema-mismatch" } {
  const parsed = RecommendationSchema.safeParse(raw);
  return parsed.success ? parsed.data : { failure: "schema-mismatch" };
}

/**
 * The facts enforcement needs about each item. Built from the request's
 * candidateFacts on the server (no Catalogue there) and from the live
 * Catalogue in the browser.
 */
export interface CitationSource {
  items: { itemId: string; status: Status["value"]; careLinks: string[] }[];
}

/** Server side: the only source available is what the request carried. */
export function sourceFromCandidateFacts(candidateFacts: CandidateFact[]): CitationSource {
  return {
    items: candidateFacts.map((c) => ({ itemId: c.itemId, status: c.status, careLinks: c.careLinks })),
  };
}

/** Browser side: the live Catalogue, which may differ from what was sent. */
export function sourceFromCatalogue(cat: Catalogue): CitationSource {
  return {
    items: cat.items.map((i) => ({
      itemId: i.itemId,
      status: i.status.value,
      careLinks: (cat.products[i.productId]?.careLinks ?? []).map((c) => c.value),
    })),
  };
}

/**
 * Drops any citedItemId that is not in `source`, has status "gone", or is not
 * a Matched_Item of `context`. If the result has no valid citation left for an
 * outcome that requires one, or a `use-existing` Recommendation has no
 * remaining citation with status "owned" or "lent-out", returns a
 * Decision_Failure instead of a thinned Recommendation.
 *
 * Requirements: 6.1, 6.2, 6.3, 6.4, 6.7, 6.8, 6.9
 */
export function enforceCitations(
  source: CitationSource,
  context: ContextPackage,
  recommendation: Recommendation,
): Recommendation | RecommendationFailure {
  const byId = new Map(source.items.map((i) => [i.itemId, i]));
  const matchedIds = new Set(context.matchedItems.map((m) => m.itemId));

  const validItems: CitationSource["items"] = [];
  for (const id of recommendation.citedItemIds) {
    const item = byId.get(id);
    if (!item) continue;
    if (item.status === "gone") continue;
    if (!matchedIds.has(id)) continue;
    validItems.push(item);
  }

  const needsCitation = recommendation.outcome === "use-existing" || recommendation.outcome === "care-repair";
  if (needsCitation && validItems.length === 0) return { failure: "no-valid-citation" };

  if (recommendation.outcome === "use-existing") {
    const hasOwnedOrLentOut = validItems.some((i) => i.status === "owned" || i.status === "lent-out");
    if (!hasOwnedOrLentOut) return { failure: "no-valid-citation" };
  }

  return { ...recommendation, citedItemIds: validItems.map((i) => i.itemId) };
}

/**
 * Keeps only Care_Options whose careLink is stored on a cited item in
 * `source`. A care-repair Recommendation with zero remaining Care_Options is
 * still valid (it is rendered as "General advice", Requirement 8.4), so this
 * never produces a Decision_Failure by itself.
 *
 * Requirements: 3.6, 8.1, 8.3, 8.4, 8.6
 */
export function enforceCareOptions(
  source: CitationSource,
  recommendation: Recommendation,
): Recommendation {
  const careOptions = (recommendation.careOptions ?? []).filter((option) => {
    const item = source.items.find((i) => i.itemId === option.itemId);
    return (
      !!item &&
      recommendation.citedItemIds.includes(option.itemId) &&
      item.careLinks.includes(option.careLink)
    );
  });
  return { ...recommendation, careOptions };
}
```

`enforceCitations` and `enforceCareOptions` run in that order twice, both times after `parseRecommendation` succeeds:

1. **On the server**, inside `runAdvisor`, with `sourceFromCandidateFacts(candidateFacts)`. This stops an invented or `gone` Item_ID from ever leaving the server.
2. **In the browser**, inside the Conversation hook, with `sourceFromCatalogue(store.getCatalogue())`, before the Recommendation is appended to the Conversation. The Catalogue may have changed since the Candidate_Set was built (an edit, a confirmed Proposed_Update, a status change to `gone`), so a citation valid on the server can be invalid now. A failure at this step is treated as a Decision_Failure of reason `no-valid-citation`.

This matches `receipt-import`'s "validate, then act, never partially" discipline.

### Outcome badge text

```typescript
// src/components/OutcomeBadge.tsx (pure mapping used by the component)
export const OUTCOME_BADGE_TEXT: Record<Outcome, string> = {
  "use-existing": "Use what you have",
  "care-repair": "Care or repair",
  buy: "Buy",
  "check-first": "Check first",
};
```

### Consulted panel projection

```typescript
// src/lib/librarian-decision/consulted-view.ts
import type { Catalogue } from "../catalogue/types";
import type { ContextPackage, MatchedItem } from "./context-package";
import type { Recommendation } from "./recommendation";

export interface ConsultedEntry {
  itemId: string;
  callNumber: string;
  productName: string;
  status: string;
  matchKind: MatchedItem["matchKind"];
  reason: string;
  cited: boolean;
}

/**
 * Pure projection for the Consulted_Panel: one entry per Matched_Item, with
 * enough data to render Call_Number/name/Status/Match_Kind/reason and whether
 * it was cited, without mounting React.
 *
 * Requirements: 7.2, 7.3
 */
export function describeConsultedPanel(
  cat: Catalogue,
  context: ContextPackage,
  recommendation: Pick<Recommendation, "citedItemIds"> | null,
): ConsultedEntry[] {
  const cited = new Set(recommendation?.citedItemIds ?? []);
  return context.matchedItems.map((m): ConsultedEntry => {
    const item = cat.items.find((i) => i.itemId === m.itemId);
    const product = item ? cat.products[item.productId] : undefined;
    return {
      itemId: m.itemId,
      callNumber: item?.callNumber ?? "",
      productName: product?.name.value ?? "",
      status: item?.status.value ?? "",
      matchKind: m.matchKind,
      reason: m.reason,
      cited: cited.has(m.itemId),
    };
  });
}
```

### The conversation hook

```typescript
// src/lib/librarian-decision/conversation.ts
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
  | { type: "ask"; need: string }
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

/** Pure reducer: the Conversation state machine Requirements 1, 4, 9, 10 describe. No I/O. */
export function reduceConversation(
  state: ConversationState,
  event: ConversationEvent,
): ConversationState;
```

`reduceConversation` only ever appends to `turns`; no event removes or reorders an existing turn, which is what makes Requirement 1.6 ("display the Conversation in the order … occurred") a direct consequence of the reducer's shape rather than something the UI must separately re-sort. On a `reply` event the reducer keeps `activeNeed` as is: it neither rebuilds `candidateFacts` nor clears `context`. On an `ask` event it replaces `activeNeed`. The `useLibrarianConversation()` hook wraps this reducer. For an `ask` it calls `buildCandidateSet` and `buildCandidateFacts` on the live Catalogue and then `fetch("/api/ask")`. For a `reply` it calls `fetch("/api/ask")` with `activeNeed.candidateFacts` and `activeNeed.context` and does not call `buildCandidateSet`. On every response it runs the live-Catalogue citation re-check, and it calls `store.confirmEdit(...)` only in response to a `confirm-update` event the user triggered — mirroring `receipt-import`'s `useReceiptImport()` wrapping `reduceReceiptImport`.

### Proposed_Update validation and confirmation

```typescript
// src/lib/librarian-decision/proposed-update.ts
import { EDITABLE_FIELDS, type Catalogue, type EditableField } from "../catalogue/types";
import type { ProposedUpdate } from "./recommendation";

/**
 * Pure: a Proposed_Update is displayable only if it names an existing
 * Item_ID and an EditableField. Everything else is discarded before the
 * Ask_Screen ever receives it.
 *
 * Requirement: 10.6
 */
export function isDisplayableProposedUpdate(
  cat: Catalogue,
  update: ProposedUpdate,
): update is ProposedUpdate & { field: EditableField } {
  const itemExists = cat.items.some((i) => i.itemId === update.itemId);
  return itemExists && (EDITABLE_FIELDS as readonly string[]).includes(update.field);
}
```

Confirming a displayable `ProposedUpdate` calls `store.confirmEdit(update.itemId, update.field as EditableField, update.proposedValue)`, i.e. the exact same `CatalogueStore` method `catalogue-core`'s own Edit_Modal uses — there is no second write path.

### Server route and Decision_Service orchestration

```typescript
// src/app/api/ask/route.ts
export async function POST(request: Request): Promise<Response>;
```

Request body: `{ need: string; candidateFacts: CandidateFact[]; priorContext?: ContextPackage; reply?: string }`. `candidateFacts` is always present: on a new Need it is the Candidate_Set the browser just built, and on a reply it is the set stored from the original Need. When `priorContext` and `reply` are both present, the route skips `runLibrarian`, validates `priorContext` with `validateContextPackage`, and calls only `runAdvisor` (Requirement 9.5). Otherwise it calls `runLibrarian` and then `runAdvisor`. A request with `reply` but no `priorContext` is `invalid_request`. The route returns `{ recommendation, context }` (200) or `{ error: DecisionFailureReason }` (503/504), exactly mirroring `src/app/api/extract/route.ts`'s response shape.

```typescript
// src/lib/librarian-decision/decision-service.ts
export type DecisionFailureReason = "network" | "timeout" | "quota" | "schema-mismatch" | "no-valid-citation";
export const DECISION_TIMEOUT_MS = 30_000; // reuses receipt-import's EXTRACTION_TIMEOUT_MS value
export const RESTING_MESSAGE = "The librarian is resting, try again later"; // same text as receipt-import

/** Pure: the user-facing message for any failure reason — always the fixed text. */
export function failureMessage(_reason?: DecisionFailureReason): string {
  return RESTING_MESSAGE;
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
```

## Data Models

librarian-decision introduces no new persisted entity and writes to the Catalogue only through `catalogue-core`'s existing `confirmEdit`. The new data model additions are the in-memory `ContextPackage`, `Recommendation`, `ProposedUpdate`, and `ConversationState`/`ConversationTurn` types above — none of them are ever written to IndexedDB directly.

**CandidateFact** is the wire shape sent to the server for each Candidate_Set item (Requirement 2.6): `{ itemId, callNumber, status, careLinks: string[], facts: { field, value, provenance, sourceId }[] }`, built in the browser by `buildCandidateFacts` from an `ItemUnit` and its `Product`. `buildCandidateFacts` iterates only over the `ItemUnit[]` that `buildCandidateSet` returned, so there is no code path that can include an excluded item. The server uses the same list as its only record of which items exist, what status they had, and which Care_Links they carry, when it enforces citations. `careLinks` is included so the server can check Care_Options without a Catalogue.

**Lookup_Status** (`"matches-found" | "no-suitable-match" | "lookup-failed"`) and **Outcome** (`"use-existing" | "care-repair" | "buy" | "check-first"`) are both finite zod enums, defined once in `context-package.ts` and `recommendation.ts` respectively, and reused by every component that renders or classifies them (`OutcomeBadge`, `ConsultedPanel`, `decision-service.ts`).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

librarian-decision's business logic (candidate ranking, schema validation, citation/Care_Link enforcement, Lookup_Status classification, the conversation reducer, Proposed_Update filtering) is pure and input-varying, so PBT applies to that layer, exactly as it does for `receipt-import`. The wording and judgment quality of what Gemini actually says — whether an explanation "addresses the Need," whether a Match_Kind is the right call, whether a repair suggestion is phrased as a possible step rather than a diagnosis — is not mechanically generatable and is instead checked by the PRD's 6 scripted scenarios (section 3.3) run against the real model, the same split `receipt-import`'s design makes for AI wording. Static copy, UI capability, navigation, accessibility, and architectural/wiring constraints (Requirements 1.1, 1.2, 1.5, 2.1, 2.4, 2.7, 3.1, 3.2, 3.4, 3.7, 4.5, 4.6, 4.7, 5.2, 5.6, 5.8, 5.10, 6.5, 6.6, 7.1, 7.4, 7.5, 7.6, 8.2, 8.5, 9.1, 9.2, 9.5 [session reuse], 10.2, 10.8, 11.1 [restated by 3.8/5.3], 11.4–11.8, 12.1–12.6) are covered as unit, integration, or scripted-scenario tests in the Testing Strategy, not as properties.

### Reflection on property redundancy

The prework identified several candidates folded rather than kept separate:

- Requirements 1.3 and 1.4 (blank/whitespace rejection, 1,000-character limit) are the two boundaries of one input-validation gate, kept as **Property 1**.
- Requirements 1.6 and 9.5 (Conversation displayed in order; a reply appends a new Recommendation) are the same append-only reducer invariant at two trigger points, kept as **Property 2**.
- Requirement 2.2 (exclude `gone`) and 2.3/2.5 (≤200 keeps all, >200 ranks top 200) are one Candidate_Set-construction property parametrized by catalogue size, kept as **Property 3**.
- Requirement 2.6 (never send outside the Candidate_Set) is its own property (**Property 4**) because it is about the request payload, not the Candidate_Set itself.
- Requirement 3.3 (Matched_Items ⊆ Candidate_Set) and 3.8/5.3 (schema validation before use) are two different pipeline stages — membership vs. shape — kept as **Property 5** and **Property 6**.
- Requirements 4.1–4.4 (matches-found / no-suitable-match / lookup-failed classification, and lookup-failed blocks any Recommendation) are one classification function, kept as **Property 7**.
- Requirements 5.1, 5.4, 5.5, 5.7, 9.3 (outcome is one of four; use-existing/care-repair need a citation; check-first needs exactly one question; at most one question for any outcome) are one shape contract over `Recommendation`, kept as **Property 8**. Requirement 5.9 (fixed badge text) is a separate, finite-domain mapping, kept as **Property 9**.
- Requirements 6.1–6.4 (citation validity: exists, is matched, not `gone`, use-existing needs owned/lent-out) are PBT-2 from requirements.md, kept as **Property 10**; 6.7–6.9 (drop-and-reclassify transform, including the all-citations-dropped failure case) is the transform built on top of Property 10's predicate, kept distinct as **Property 11** because it is about idempotent repair, not raw validity.
- Requirements 3.6, 8.1, 8.3, 8.4, 8.6 (Care_Options traceable to stored Care_Links; zero-Care_Option care-repair still valid as "general advice") are one Care_Option-validity property, kept as **Property 12**.
- Requirement 7.2/7.3 (panel surfaces every field and marks citations) is one projection property, kept as **Property 13**.
- Requirement 9.4 (no qualifying Unknown ⇒ no Clarifying_Question) and 9.6 (at most one Gemini call per step per Need/reply) are different concerns — presence of a question vs. call-count discipline — kept as **Property 14** and **Property 15**.
- Requirement 10.1 (Proposed_Update shape) is a schema property, kept as **Property 16**, distinct from Requirements 10.3/10.5/10.7/11.3 (no mutation without confirmation, at any trigger point including Decision_Failure), unified as **Property 17** — this is PBT-5's pattern reused. Requirement 10.4 (confirm writes via `confirmEdit` with `confirmed` provenance) is kept as **Property 18**, and 10.6 (discard unknown Item_ID / non-editable Fact) as **Property 19**.
- Requirement 11.2 (failure message never leaks detail) is kept as **Property 20**, the same shape as `receipt-import`'s Property 22.
- The server pass (against `candidateFacts`) and the browser pass (against the live Catalogue) of citation enforcement call the same pure functions, so Properties 10, 11 and 12 are quantified over any citation source and cover both. **Property 21** is kept separate because it checks the browser-specific behavior: the Catalogue changed after the server pass, and display must follow the live state.
- Requirements 9.5 and 9.6 are combined in **Property 15**: new Needs are bounded at one call per step, and a reply makes zero Librarian calls and zero Candidate_Set rebuilds.

### Property 1: Blank, whitespace-only, and oversized Needs never reach the Decision_Service

*For any* string composed entirely of whitespace (including the empty string), and *for any* string longer than 1,000 characters, submitting it as a Need is rejected before any call to the Decision_Service, the Ask_Screen shows the matching message, and the Conversation gains no new turn.

**Validates: Requirements 1.3, 1.4**

### Property 2: The Conversation only ever grows, in the order turns occurred

*For any* sequence of Needs, Recommendations, Clarifying_Questions, and replies dispatched to `reduceConversation`, the resulting `turns` array is exactly the previous `turns` array with zero or one new turn appended at the end, never reordered, inserted earlier, or removed.

**Validates: Requirements 1.6, 9.5**

### Property 3: Candidate_Set construction respects the 200-item rule and never includes a `gone` item

*For any* Catalogue C and any Need text, every item in `buildCandidateSet(C, need)` has `status.value !== "gone"`; when C has 200 or fewer non-`gone` items, the Candidate_Set contains exactly those items; when C has more than 200, the Candidate_Set has exactly 200 items, all drawn from C's non-`gone` items.

**Validates: Requirements 2.2, 2.3, 2.5**

### Property 4: The request never carries an item outside the Candidate_Set

*For any* Catalogue C, any Need, and the resulting Candidate_Set S, every `itemId` in `buildCandidateFacts(C, S)` and in `buildLibrarianRequest(need, buildCandidateFacts(C, S))`'s payload is the `itemId` of some item in S, and no `itemId` of an item in C but not in S appears anywhere in either.

**Validates: Requirements 2.6**

### Property 5: Every Matched_Item belongs to the Candidate_Set it was built from

*For any* Catalogue C, Need, Candidate_Set S built from C, and any schema-valid Context_Package P a stub Librarian returns for S, every `matchedItems[i].itemId` in P is the `itemId` of some item in S.

**Validates: Requirements 3.3**

### Property 6: Context_Package and Recommendation are accepted if and only if they match their schema

*For any* JSON value, `validateContextPackage` accepts it if and only if it matches `ContextPackageSchema`, reporting `schema-mismatch` otherwise with no Context_Package produced; *for any* JSON value, `parseRecommendation` accepts it if and only if it matches `RecommendationSchema` (including the outcome-shape refinements), reporting `schema-mismatch` otherwise with no Recommendation produced and the Catalogue left unchanged.

**Validates: Requirements 3.8, 5.3**

### Property 7: Lookup_Status classification is exact, and a failed lookup never yields a Recommendation

*For any* stub Librarian outcome: a matched-item count of one or more with no failure classifies as `matches-found`; a count of zero with no failure classifies as `no-suitable-match`; any Decision_Failure classifies as `lookup-failed` and in that case no Recommendation is produced and no Outcome (including `buy`) is ever rendered.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.7**

### Property 8: Every accepted Recommendation satisfies its outcome's shape contract

*For any* Recommendation accepted by `parseRecommendation`: `outcome` is exactly one of `use-existing`, `care-repair`, `buy`, `check-first`; if `outcome` is `use-existing` or `care-repair`, `citedItemIds` has at least one entry; if `outcome` is `check-first`, `clarifyingQuestion` is present; and every accepted Recommendation, regardless of outcome, has at most one `clarifyingQuestion`.

**Validates: Requirements 5.1, 5.4, 5.5, 5.7, 9.3**

### Property 9: The Outcome badge text mapping is total and fixed

*For all* four Outcome values, `OUTCOME_BADGE_TEXT[outcome]` returns a non-empty string, the mapping is total over the Outcome domain, and the text returned for each specific Outcome is always the one fixed string the requirement names ("Use what you have", "Care or repair", "Buy", "Check first").

**Validates: Requirements 5.9**

### Property 10: A Cited_Item is valid only if it is real, matched, non-`gone`, and status-consistent (PBT-2)

*For any* citation source X (either `sourceFromCandidateFacts(F)` for any candidateFacts F, or `sourceFromCatalogue(C)` for any Catalogue C), Context_Package P, and Recommendation R, `enforceCitations(X, P, R)`'s resulting `citedItemIds` contains only ids that exist in `X.items`, are present in `P.matchedItems`, do not have `status.value === "gone"`, and — when `R.outcome === "use-existing"` — include at least one id whose status is `owned` or `lent-out` whenever the result is not a failure.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4**

### Property 11: Dropping invalid citations is idempotent and fails closed when nothing valid remains

*For any* citation source X, Context_Package P, and Recommendation R: running `enforceCitations` twice in a row produces the same result as running it once; if R has at least one valid citation left (and, for `use-existing`, at least one with status `owned` or `lent-out`), the result is a Recommendation containing only the valid citations and is not a failure; if zero valid citations remain for an outcome that requires one, or `use-existing` loses every `owned`/`lent-out` citation, the result is `{ failure: "no-valid-citation" }`.

**Validates: Requirements 6.7, 6.8, 6.9**

### Property 12: Every displayed Care_Option traces to a stored Care_Link of a cited item, and an empty set is still valid

*For any* citation source X and Recommendation R (before or after `enforceCitations`), `enforceCareOptions(X, R)`'s resulting `careOptions` contains only entries whose `careLink` is in the `careLinks` of an item in `X.items` whose `itemId` is also in `R.citedItemIds`; a `care-repair` Recommendation whose `careOptions` is empty after filtering is still a valid, displayable Recommendation (rendered as "General advice"), never a Decision_Failure.

**Validates: Requirements 3.6, 8.1, 8.3, 8.4, 8.6**

### Property 13: The Consulted_Panel projection always surfaces every Matched_Item's fields and citation status

*For any* Catalogue C, Context_Package P, and Recommendation (or its absence), `describeConsultedPanel(C, P, recommendation)` returns exactly one entry per `matchedItems` entry in P, each carrying that item's Call_Number, product name, Status, Match_Kind, and reason, and `cited` is `true` for an entry if and only if its `itemId` is in the Recommendation's `citedItemIds`.

**Validates: Requirements 7.2, 7.3**

### Property 14: A Clarifying_Question appears if and only if the Context_Package carries a qualifying Unknown

*For any* stub Context_Package and stub Advisor output modeled with a `hasQualifyingUnknown` flag, the resulting Recommendation has a `clarifyingQuestion` if and only if the flag is set, and `outcome === "check-first"` if and only if a `clarifyingQuestion` is present.

**Validates: Requirements 9.4**

### Property 15: A new Need runs each step at most once, and a reply runs only the Advisor on the stored Context_Package

*For any* submitted Need processed through the orchestrator against call-counting stub Librarian and Advisor services, the Librarian stub is invoked at most once and the Advisor stub at most once. *For any* reply to a Clarifying_Question about a Need whose Context_Package is P and `candidateFacts` is F, the Librarian stub is invoked zero times, `buildCandidateSet` is invoked zero times, the Advisor stub is invoked exactly once with P and F unchanged, and the stored Context_Package after the reply deep-equals P.

**Validates: Requirements 9.5, 9.6**

### Property 16: A Proposed_Update always names an Item_ID, a Fact, and both values

*For any* Recommendation accepted by `parseRecommendation` that carries a `proposedUpdate`, that `proposedUpdate` has a non-empty `itemId`, a non-empty `field`, and both a `currentValue` and a `proposedValue`.

**Validates: Requirements 10.1**

### Property 17: The Catalogue never changes without an explicit confirmation (PBT-5 pattern)

*For any* Catalogue C and any sequence of Needs, replies, Recommendations, and Proposed_Updates in which no Proposed_Update is confirmed — including sequences containing a Decision_Failure, a dismissed Proposed_Update, or a Proposed_Update naming an Item_ID absent from C — the Catalogue after the sequence deep-equals C.

**Validates: Requirements 10.3, 10.5, 10.7, 11.3**

### Property 18: Confirming a Proposed_Update writes exactly that change, as confirmed, through the one edit path

*For any* Catalogue C and any displayable Proposed_Update U (per Property 19), confirming U calls `confirmEdit(U.itemId, U.field, U.proposedValue)`; the resulting Catalogue has that Fact's `value` equal to `U.proposedValue` and `provenance` equal to `"confirmed"`, and every other Fact of every Item_Unit is unchanged.

**Validates: Requirements 10.4**

### Property 19: A Proposed_Update naming an unknown item or a non-editable field is never displayed

*For any* Catalogue C and any Proposed_Update U, `isDisplayableProposedUpdate(C, U)` is `true` if and only if U's `itemId` exists in `C.items` and U's `field` is one of catalogue-core's `EDITABLE_FIELDS`; a non-displayable Proposed_Update is discarded before the Ask_Screen ever receives it.

**Validates: Requirements 10.6**

### Property 20: The failure message never leaks internal error detail

*For any* internal error (thrown exception, rejected fetch, zod validation error, timeout, `no-valid-citation`), the message rendered to the user is always exactly the fixed Resting_Message text, and never contains a stack trace, HTTP status code, or error class/constructor name.

**Validates: Requirements 11.2**

### Property 21: Citations are re-checked against the live Catalogue before display

*For any* Catalogue C0 from which a Candidate_Set was built, any Recommendation R that passed server enforcement against C0's `candidateFacts`, and any later Catalogue C1 derived from C0 by edits (including marking items `gone` or removing items), the Recommendation displayed is the result of `enforceCitations(sourceFromCatalogue(C1), P, R)` and `enforceCareOptions`: it cites only items that exist in C1 and are not `gone` in C1, it shows only Care_Links stored in C1 on a cited item, and if no valid citation remains where one is required, no Recommendation is displayed and the Resting_Message is shown instead.

**Validates: Requirements 6.1, 6.3, 6.4, 6.7, 6.8, 8.3**

## Error Handling

- **Blank, whitespace-only, or oversized Need** (Requirement 1.3, 1.4): rejected synchronously before any I/O; the Ask_Screen shows the specific message and the Conversation stage stays unchanged (Property 1).
- **Decision_Failure** (network error, timeout, quota, schema mismatch on either step, or `no-valid-citation` after citation enforcement, Requirement 11): `decision-service.ts` normalizes every failure into one fixed `DecisionFailureReason` code; the client never renders `error.message` or a status code, only the Resting_Message (Property 20). The Conversation reducer appends a `decision-failure` turn and offers "Try again," which resubmits the same Need or reply (Requirement 4.5).
- **Gemini timeout**: each of `runLibrarian` and `runAdvisor` races its Gemini call against a 30-second timer (`AbortController`), identical to `receipt-import/extraction.ts`'s pattern — no special client-side handling needed.
- **Context_Package / Recommendation schema mismatch** (Requirement 3.8, 5.3): caught at the route level immediately after the respective Gemini call; treated as a `schema-mismatch` Decision_Failure. Because the Advisor is never called with an invalid Context_Package, a Librarian schema mismatch short-circuits before any Advisor call is made (contributing to Property 15's "at most one call per step" guarantee holding even on failure). A failed reply leaves the stored Context_Package and `candidateFacts` untouched so "Try again" can resend the same reply.
- **Invalid or dropped citations** (Requirement 6.7–6.9): handled by `enforceCitations` at two points. The server pass checks against the request's `candidateFacts`; a Recommendation reduced to zero valid citations becomes a `no-valid-citation` Decision_Failure. The browser pass checks against the live Catalogue before display; if an item was edited to `gone` or removed after the Candidate_Set was built, the citation is dropped, and if that leaves no valid citation the Ask_Screen shows the Resting_Message. Neither pass writes to the Catalogue.
- **Reply without a stored Context_Package** (Requirement 9.5): a `reply` request with no `priorContext` is rejected as `invalid_request`, and no Librarian call is made as a fallback. The reducer cannot normally produce this state, since a reply is only offered after a Recommendation with a Clarifying_Question. If the Catalogue changed between the Need and the reply, the stored `candidateFacts` stay as they were; the browser re-check is what catches any resulting stale citation.
- **Invalid `priorContext` on a reply**: validated with `validateContextPackage` on the server; a mismatch is a `schema-mismatch` Decision_Failure.
- **Proposed_Update referencing an unknown item or non-editable field** (Requirement 10.6): filtered out by `isDisplayableProposedUpdate` before the Ask_Screen renders anything; this is not surfaced as an error to the user, since it was never a Proposed_Update the user could act on.
- **CatalogueStore write rejection on confirm** (`CatalogueValidationError`, `CatalogueStorageError` from catalogue-core): caught at the hook's confirm call site; the Proposed_Update stays available for another attempt, and the Ask_Screen shows "the update could not be saved," reusing the same banner pattern `receipt-import`'s pipeline hook already uses for storage errors.
- **Prompt injection via Need, reply, or Catalogue text** (Requirement 11.5): both `librarian.ts` and `advisor.ts` wrap every piece of user- or catalogue-derived text in a fenced evidence block, reusing `receipt-import`'s `buildEvidenceBlock`/`fenceFor` pattern re-implemented locally; a concrete fixture test (not PBT) asserts injected instructions are never followed.

## Testing Strategy

**Property tests** (Vitest + fast-check, `tests/librarian-decision/*.property.test.ts`): implement Properties 1–21 above, each as a single fast-check property run for a minimum of 100 iterations, tagged with a comment referencing the design property, e.g.:

```typescript
// Feature: librarian-decision, Property 10: A Cited_Item is valid only if it is real, matched, non-gone, and status-consistent
test.prop(..., { numRuns: 100 }) // fast-check
```

| Property | Test file |
|---|---|
| 1 | `tests/librarian-decision/need-validation.property.test.ts` |
| 2 | `tests/librarian-decision/conversation-order.property.test.ts` |
| 3 | `tests/librarian-decision/candidate-set.property.test.ts` |
| 4 | `tests/librarian-decision/candidate-payload.property.test.ts` |
| 5 | `tests/librarian-decision/matched-item-membership.property.test.ts` |
| 6 | `tests/librarian-decision/schema.property.test.ts` |
| 7 | `tests/librarian-decision/lookup-status.property.test.ts` |
| 8 | `tests/librarian-decision/outcome-shape.property.test.ts` |
| 9 | `tests/librarian-decision/outcome-badge.property.test.ts` |
| 10 | `tests/librarian-decision/citation-validity.property.test.ts` |
| 11 | `tests/librarian-decision/citation-enforcement.property.test.ts` |
| 12 | `tests/librarian-decision/care-option-validity.property.test.ts` |
| 13 | `tests/librarian-decision/consulted-panel.property.test.ts` |
| 14 | `tests/librarian-decision/clarifying-question.property.test.ts` |
| 15 | `tests/librarian-decision/call-count.property.test.ts` |
| 16 | `tests/librarian-decision/proposed-update-shape.property.test.ts` |
| 17 | `tests/librarian-decision/no-mutation-without-confirmation.property.test.ts` |
| 18 | `tests/librarian-decision/confirm-update.property.test.ts` |
| 19 | `tests/librarian-decision/proposed-update-filter.property.test.ts` |
| 20 | `tests/librarian-decision/failure-message.property.test.ts` |
| 21 | `tests/librarian-decision/live-citation-recheck.property.test.ts` |

Generators live in `tests/librarian-decision/arbitraries.ts`: `arbNeed`, `arbWhitespaceOnlyText`, `arbOversizedNeed`, `arbMatchedItem`, `arbContextPackage`, `arbRecommendation` (biased across all four outcomes, with and without citations/questions/updates), `arbProposedUpdate`, `arbDecisionFailureReason`, `arbConversationEvent`, built on fast-check's `fc.record`, `fc.array`, `fc.constantFrom`, `fc.string()`, and **reusing `tests/catalogue/arbitraries.ts`'s `arbCatalogue`, `arbItemUnit`, `arbEditableField`** wherever a property needs a starting `Catalogue` — exactly as `tests/receipt-import/arbitraries.ts` already does, so no Catalogue generator is duplicated a third time. No Gemini call happens in any property test: `buildCandidateSet`, `buildCandidateFacts`, `sourceFromCandidateFacts`, `sourceFromCatalogue`, `rankByRelevance`, `validateContextPackage`, `parseRecommendation`, `enforceCitations`, `enforceCareOptions`, `classifyLookupStatus`, `reduceConversation`, `describeConsultedPanel`, and `isDisplayableProposedUpdate` are all pure functions exercised directly on generated data; `CatalogueStore.confirmEdit` is exercised against the same in-memory `IDBFactory` test double `catalogue-core` and `receipt-import` already use.

**Unit/example tests** (Vitest, `tests/librarian-decision/*.test.ts`) cover what the properties don't:

- UI capability: Ask_Screen text input and character-limit messaging (1.1, 1.4); Drawer_View "Ask the librarian" button and back navigation (1.5); "Try again" action on a failed lookup (4.5); `buy` rendered with the same prominence as other outcomes (5.8); final-decision statement and absence of any purchase/booking API (5.10); Care_Link rendered as a labelled clickable URL (8.2); repair suggestions phrased as possible steps in the fixed scripted-scenario transcripts, never a confirmed diagnosis (8.5); Proposed_Update Confirm/Dismiss controls render current and proposed values (10.2); Google-data-use and made-up-content note renders on the Ask_Screen (11.7); Consulted_Panel keyboard and screen-reader reachability (7.6) and card-to-Detail_View navigation (7.4).
- Reply flow (9.5): an integration test against `POST /api/ask` with stubbed Gemini. A request with `reply` and `priorContext` makes exactly one Gemini call (Advisor) and returns the same context. A request with `reply` and no `priorContext` returns `invalid_request` with zero Gemini calls. A hook-level test confirms `buildCandidateSet` is not called on a reply and that the stored `candidateFacts` are resent unchanged.
- Server has no Catalogue: a static import-graph assertion that `librarian.ts`, `advisor.ts` and `route.ts` import nothing from `src/lib/catalogue/store.ts` or IndexedDB code, and that `runAdvisor` and the enforcement functions accept only `candidateFacts` or a `CitationSource`.
- Session reuse: a confirmed Edit_Modal or Proposed_Update change is visible to the very next Candidate_Set built in the same session (2.4, 10.8) — an integration test against the real `CatalogueStore`, since catalogue-core's own Requirement 4.5 already guarantees immediate availability; this test only confirms librarian-decision calls `getCatalogue()` fresh each time rather than caching a stale snapshot.
- Fixed-example coverage of Match_Kind wording (3.4), the no-suitable-match Consulted_Panel copy (7.5), the no-suitable-match explanation copy (4.6), the `buy` explanation covering why existing items don't fit (5.6), the lent-out/broken explanation phrasing (6.5, 6.6), and the "addresses the Need" quality bar (5.2) — layered as concrete transcript snapshots over the pure schema/shape properties that already prove the underlying structure is sound.
- Prompt-injection fixture (11.5): Need and reply text containing an embedded instruction-like string, asserting the Decision_Service's output is still parsed strictly as structured data and the injected text is never treated as a system/control instruction — one or two concrete fixtures, matching `receipt-import`'s existing treatment of the identical concern.
- Architectural/wiring checks: the Gemini API key is read only inside `src/app/api/ask/route.ts` / `librarian.ts` / `advisor.ts` and never imported by any client component (11.6, static import-graph assertion); librarian-decision modules call only catalogue-core's exported `CatalogueStore`/`rules.ts`/`search.ts` functions, never reach into IndexedDB directly (reuse discipline matching `receipt-import`'s 11.1); the Decision_Service makes no server-side persistence call of any kind (11.8); a fake-timer test with delays at 29s and 31s exercises the 30-second cutoff for each of `runLibrarian` and `runAdvisor` (11.4).
- The 6 PRD scripted scenarios (section 3.3) run by hand against the real Gemini model and the Sample_Catalogue, recorded with their expected and actual outcomes in the write-up — covering Requirements 12.1–12.6 and every wording-dependent acceptance criterion the prework marked not testable by PBT (3.4, 3.7, 4.6, 5.2, 5.6, 6.5, 6.6, 8.5, 9.1, 9.2).

Both property and unit tests run under `vitest --run` (no watch mode) in CI and locally, alongside `catalogue-core`'s and `receipt-import`'s existing suites under `tests/catalogue/` and `tests/receipt-import/`. Property tests for `CatalogueStore`-touching behavior (Property 18) reuse the existing in-memory `IDBFactory` test double rather than introducing a second one.
