# Design Document

## Overview

receipt-import turns pasted receipt text into filed, source-linked Item_Units with minimal typing. It is a thin pipeline — `save Source → extract → propose → review → confirm → file` — built entirely on top of `catalogue-core`'s existing data model, validation, and `CatalogueStore`. receipt-import introduces no new persistence layer, no new identity scheme, and no new Fact/Provenance semantics: every write it makes is a call into `src/lib/catalogue/rules.ts` / `src/lib/catalogue/store.ts`, so every guarantee catalogue-core already proves (stable IDs, unique call numbers, non-empty `sourceIds`, schema-valid catalogues) is inherited for free rather than re-implemented or re-tested.

The feature owns three things that are genuinely new:

1. **A Proposal stage** — an unsaved, in-memory, reviewable draft of one receipt line, with its own uncertainty/provenance handling, that exists only between extraction and the user's accept/edit/reject/not-keeping decision. Proposals never touch IndexedDB; only the Item_Units created from an accepted or not-keeping Proposal go through `CatalogueStore`.
2. **The Extraction_Service** — a server-side Next.js route handler that calls Gemini with receipt text and returns JSON, validated against a `ProposalSchema` before any Proposal is created.
3. **Pipeline-level safety nets** — saving the Source before extraction, duplicate-receipt detection by content fingerprint, extraction-failure handling with retry/manual-entry fallback, and a static "coming soon" mailbox card.

receipt-import does **not** redefine `ItemUnit`, `Product`, `Source`, `Fact`, `Provenance`, `Status`, `OwnerLabel`, `Catalogue`, `CatalogueStore`, or any zod schema in `src/lib/catalogue/types.ts`. It does not decide what to recommend (`librarian-decision`'s job) and does not implement ZIP export/import (`catalogue-core`'s job).

## Architecture

```mermaid
graph TD
    subgraph Browser
        Screen[Add_Receipts_Screen<br/>src/app/add/page.tsx]
        ReviewList[ProposalReviewList<br/>src/components/ProposalCard.tsx]
        ManualForm[ManualEntryForm<br/>src/components/ManualEntryForm.tsx]
        MailboxCard[MailboxCard<br/>src/components/MailboxCard.tsx]
        Pipeline["useReceiptImport() hook<br/>src/lib/receipt-import/pipeline.ts"]
        Fingerprint["src/lib/receipt-import/fingerprint.ts"]
        Store["CatalogueStore<br/>src/lib/catalogue/store.ts (reused, unmodified)"]
    end

    subgraph Server
        ExtractRoute["src/app/api/extract/route.ts"]
        ExtractionService["src/lib/receipt-import/extraction.ts<br/>(prompt + Gemini call)"]
        ProposalSchema["src/lib/receipt-import/proposal.ts<br/>(ProposalSchema, zod)"]
        Gemini[(Gemini Flash-Lite)]
    end

    Screen --> Pipeline
    Pipeline -->|1. compute fingerprint| Fingerprint
    Pipeline -->|2. save Receipt_Source first| Store
    Pipeline -->|3. POST receipt text| ExtractRoute
    ExtractRoute --> ExtractionService
    ExtractionService -->|prompt| Gemini
    Gemini -->|JSON| ExtractionService
    ExtractionService -->|validate| ProposalSchema
    ExtractRoute -->|validated Proposals or 4xx/5xx| Pipeline
    Pipeline --> ReviewList
    ReviewList -->|accept / not-keeping| Pipeline
    Pipeline -->|4. addItemFromExtraction| Store
    ManualForm -->|addManualItem| Store
    Screen --> MailboxCard
```

Only the Extraction_Service (`src/app/api/extract/route.ts` and its helpers) runs on the server; everything else — fingerprinting, Proposal state, review decisions, filing — runs in the browser and calls the same `CatalogueStore` instance the rest of the app uses, exactly as `catalogue-core`'s design already anticipates (`ReceiptImport -->|addItemFromExtraction| Store` in that design's architecture diagram).

### Layering

- **`src/lib/receipt-import/proposal.ts`** — `Proposal` type and `ProposalSchema` (zod): the shape the Extraction_Service's JSON must match, plus the in-browser Proposal draft type (adds `uncertainFields`, `ownerLabel` default, `location`, review state). Pure types/schemas, no I/O.
- **`src/lib/receipt-import/extraction.ts`** — server-only: builds the Gemini prompt (receipt text as a fenced, labelled "evidence" block, never concatenated into an instruction string), calls the model, parses its JSON response, and validates it against `ProposalSchema`. Exposes a pure `validateExtractionOutput(raw: unknown): Proposal[] | ExtractionFailureReason` so the schema-validation logic is unit/property-testable without a network call.
- **`src/lib/receipt-import/fingerprint.ts`** — pure function `fingerprint(text: string): string` (normalize: trim, collapse whitespace, lowercase, then apply a small synchronous string hash written in plain TypeScript, a 53-bit cyrb53-style or 32-bit FNV-1a hash returned as a hex string). It runs in the browser, so it has no Node `crypto`, Web Crypto (`crypto.subtle`), or other async dependency, and it returns a `string` directly rather than a `Promise`. No I/O; directly property-testable, and callable from the pure reducer and pipeline without `await`.
- **`src/lib/receipt-import/quantity.ts`** — pure `expandQuantity(proposal, decision): ExtractionInput[]` — turns one reviewed Proposal with Quantity N into N `ExtractionInput`/`ManualItemInput` objects (catalogue-core's existing input types), one per unit, all sharing one product description, ready to be fed to `addItemFromExtraction` in a loop. This is the only new "fan-out" logic; everything after it is catalogue-core's existing single-item creation path, called N times against the *same* `cat` so all N share a productId only on the first call — see **Components and Interfaces** below for the exact mechanism.
- **`src/lib/receipt-import/pipeline.ts`** — the `useReceiptImport()` React hook: orchestrates fingerprinting, saving the Source via `CatalogueStore`-exposed primitives, calling `/api/extract`, holding Proposal review state, and calling `store.addItemFromExtraction` / `store.addManualItem` on accept/not-keeping. This is the module most of the browser-side correctness properties target, built so its core transition function is pure and testable without React (see below).
- **UI components** (`src/app/add/page.tsx`, `src/components/ProposalCard.tsx`, `src/components/ManualEntryForm.tsx`, `src/components/MailboxCard.tsx`, `src/components/DuplicateWarning.tsx`) consume the hook; they contain no business logic beyond event wiring.
- **`src/app/api/extract/route.ts`** — the only file that imports `extraction.ts`'s Gemini-calling path; keeps the API key server-side per `tech.md`.

### Extending `CatalogueStore` without modifying its contract

catalogue-core's `CatalogueStore` already exposes `addItemFromExtraction(input: ExtractionInput, sourceId: string)` and `addManualItem(input: ManualItemInput)`, but neither method currently creates a `Source` for a pasted receipt before filing items — `addManualItem` creates a synthetic source only when `input.sourceId` is omitted, and `addItemFromExtraction` requires an existing `sourceId`. receipt-import needs to save the Receipt_Source *before* calling the Extraction_Service, independent of whether any item is ever filed from it (Requirement 2.1). catalogue-core's current public API has no "save a bare Source" method.

**Decision:** add one new, narrowly-scoped method to `CatalogueStore` — `saveReceiptSource(text: string): Promise<Source>` — that persists a `Source` of `type: "receipt"` with the given text and returns it, without creating any Item_Unit or Product. This is implemented in `src/lib/catalogue/store.ts` as a peer of `addManualItem`/`addItemFromExtraction` (same transact/validate pattern), and a companion pure rule `saveSource(cat: Catalogue, text: string): { next: Catalogue; source: Source }` in `src/lib/catalogue/rules.ts`. This is additive: it does not change any existing type, schema, or exported function's behavior, and catalogue-core's existing properties and tests are unaffected. It is called out explicitly here because it is a (small) change to catalogue-core's surface made in service of this spec, not a redefinition of anything catalogue-core already guarantees. The only other catalogue-core change is `resolveCategoryCode` in `ids.ts`, described under "Category picker and prefix resolution" below.

Everything else receipt-import needs — filing with correct Status, Provenance, sourceIds, call numbers, and referential integrity — is already satisfied by calling the existing `addItemFromExtraction` / `addManualItem` with the right `ExtractionInput`/`ManualItemInput` and the saved Source's id.

## Components and Interfaces

### Proposal shape

```typescript
// src/lib/receipt-import/proposal.ts
import { z } from "zod";
import { OwnerLabelSchema } from "../catalogue/types";

/** What the Extraction_Service must return for one receipt line. */
export const ExtractedLineSchema = z.object({
  name: z.string().min(1),
  category: z.string().min(1),
  quantity: z.number().int().positive().optional(), // absent => Proposal.quantity = 1
  price: z.number().nonnegative().optional(),
  purchaseDate: z.string().optional(), // ISO date, best-effort
  store: z.string().optional(),
  uncertainFields: z.array(z.string()).optional(), // Librarian-flagged uncertainty
  inferredFields: z.array(z.string()).optional(),   // fields derived, not read directly
});
export type ExtractedLine = z.infer<typeof ExtractedLineSchema>;

/** The Extraction_Service response: zero or more lines. */
export const ExtractionResponseSchema = z.object({
  lines: z.array(ExtractedLineSchema),
});

/** One field of a Proposal, carrying the same Provenance vocabulary as catalogue-core. */
export interface ProposalField<T> {
  value: T;
  provenance: "extracted" | "inferred" | "confirmed";
  uncertain: boolean;
}

/** An in-browser, unsaved, reviewable draft. Never persisted directly. */
export interface Proposal {
  proposalId: string;      // local id, not an Item_ID
  sourceId: string;        // the already-saved Receipt_Source
  name: ProposalField<string>;
  category: ProposalField<string>;
  quantity: ProposalField<number>;   // defaulted to 1 per Requirement 3.6
  price?: ProposalField<number>;
  purchaseDate?: ProposalField<string>;
  store?: ProposalField<string>;
  ownerLabel: ProposalField<"personal" | "shared">; // defaults to "personal", Requirement 6.2
  location?: ProposalField<string>;
  decision?: "accept" | "reject" | "not-keeping";
}

export type ExtractionFailureReason =
  | "network" | "timeout" | "quota" | "schema-mismatch" | "no-products";

/** Pure: turns raw Extraction_Service JSON into Proposals or a failure reason. No I/O. */
export function proposalsFromExtractionResponse(
  raw: unknown,
  sourceId: string,
): { proposals: Proposal[] } | { failure: ExtractionFailureReason };
```

`proposalsFromExtractionResponse` is the function Requirement 3's properties target: it is a pure `unknown -> Proposal[] | failure` mapping, independent of the network call that produced `raw`.

### Quantity expansion and filing

```typescript
// src/lib/receipt-import/quantity.ts
import type { Catalogue, ExtractionInput, ManualItemInput, Status } from "../catalogue/types";
import type { Proposal } from "./proposal";

/**
 * Build one ExtractionInput per unit for a Proposal with Quantity N (1..50).
 * All N inputs carry identical product fields (name/category/careLinks/keywords),
 * so that when they are filed through `addItemFromExtraction` with the *first*
 * call's returned productId reused for the rest, all N created Item_Units share
 * one Product (Requirement 7.1, 7.2 — same as catalogue-core Property 3's
 * uniqueness guarantee applied N times, plus one shared productId).
 */
export function expandProposalToInputs(
  proposal: Proposal,
  status: Status, // "owned" for accept, "gone" for not-keeping
): ExtractionInput[];

/** Quantity validation: integer >= 1. Requirement 7.4. */
export function isValidQuantity(quantity: unknown): boolean;

/** Requirement 7.5: quantities over 50 require a separate confirmation step. */
export const QUANTITY_CONFIRM_THRESHOLD = 50;
```

To make all N units from one Proposal share a single Product without adding a new catalogue-core primitive, filing a multi-quantity Proposal calls `store.addItemFromExtraction` once to create the Product and first Item_Unit, then calls a second, already-existing catalogue-core capability for the remaining N−1 units: a sibling-unit input that references the first call's returned `productId` directly rather than creating a new Product. This requires one more small, additive catalogue-core function:

```typescript
// addition to src/lib/catalogue/rules.ts (peer of addItemFromExtraction)
export function addSiblingUnit(
  cat: Catalogue,
  productId: string,
  input: Omit<ExtractionInput, "name" | "category" | "careLinks" | "keywords">,
  sourceId: string,
): Catalogue; // creates one ItemUnit referencing the existing productId; no new Product
```

and a corresponding `CatalogueStore.addSiblingUnit(...)` following the same transact/validate pattern as the store's other mutators. This keeps "one Product shared by N units" expressible without receipt-import reaching past `rules.ts`'s validated, atomic write path. Both new rules functions reuse `buildRecords`'s `fact(...)`/`nextCallNumber` helpers already in `rules.ts`.

### The pipeline hook

```typescript
// src/lib/receipt-import/pipeline.ts
export interface ReceiptImportState {
  stage: "idle" | "saving" | "duplicate-warning" | "extracting" | "reviewing" | "failed";
  source?: Source;
  duplicateOf?: Source;         // set when stage === "duplicate-warning"
  proposals: Proposal[];
  failureReason?: ExtractionFailureReason;
}

export type ReceiptImportEvent =
  | { type: "submit"; text: string }
  | { type: "confirm-duplicate-import" }
  | { type: "cancel-duplicate" }
  | { type: "retry" }
  | { type: "enter-by-hand" }
  | { type: "edit-field"; proposalId: string; field: string; value: unknown }
  | { type: "decide"; proposalId: string; decision: "accept" | "reject" | "not-keeping" }
  | { type: "extraction-result"; result: { proposals: Proposal[] } | { failure: ExtractionFailureReason } };

/** Pure reducer: the state machine Requirements 1, 8, 9 describe. No I/O, no React. */
export function reduceReceiptImport(
  state: ReceiptImportState,
  event: ReceiptImportEvent,
): ReceiptImportState;
```

`reduceReceiptImport` is deliberately a pure, synchronous reducer (same shape as a Redux/`useReducer` reducer) so that the submit-validation, duplicate-detection branching, and failure-handling transitions (Requirements 1.3, 1.4, 8.2–8.5, 9.1–9.4) are testable as pure state transitions. The `useReceiptImport()` hook wraps this reducer and performs the actual I/O (`store.saveReceiptSource`, `fetch("/api/extract")`, `store.addItemFromExtraction`, `store.addSiblingUnit`) in response to the stage transitions, dispatching `extraction-result` back into the reducer when the network call settles.

### Extraction_Service route

```typescript
// src/app/api/extract/route.ts
export async function POST(request: Request): Promise<Response>;
```

Request body: `{ text: string }`. Response: `{ lines: ExtractedLine[] }` (200) or `{ error: "quota" | "timeout" | "upstream" }` (503/504) which the client maps to `ExtractionFailureReason`. The handler wraps the Gemini call in a 30-second timeout (Requirement 9.8) and never forwards the raw Gemini error or stack trace in the response body (Requirement 9.6) — only one of the fixed reason codes above.

### Category picker and prefix resolution
The category of a Proposal is chosen through a `CategoryPicker` combobox (`src/components/CategoryPicker.tsx`) used by `ProposalCard` and `ManualEntryForm` (Requirement 13). It is presentational; its list and its create option come from a pure function in `src/lib/receipt-import/category-options.ts`:
```typescript
export interface CategoryOptions {
  options: { name: string; code: string }[];   // existing + starter categories, de-duplicated ignoring case, sorted A to Z
  create?: { name: string; code: string };     // present only when the query matches no option
}
export const STARTER_CATEGORIES: readonly string[];
export function normalizeCategoryName(name: string): string;  // trim, collapse whitespace; comparison is case-insensitive
export function categoryOptions(cat: Catalogue, query: string): CategoryOptions;
```
Matching is case- and whitespace-insensitive. Typing "kitchen" when "Kitchen" exists selects the existing category and offers no create option (13.4). Choosing or creating a category goes through `applyProposalEdit(proposal, "category", name)`, which sets Provenance `confirmed` (13.7). A new category is not written anywhere until the Proposal is filed (13.3), because a category exists in the Catalogue only as the `category` Fact on a Product.

**Unique call-number prefixes.** `categoryCodeFromName` takes the first three letters, so "Kitchen" and "Kite" would both give `KIT`. catalogue-core's call numbers stay unique through the sequence number, but two categories sharing a prefix would be confusing. A new function in `src/lib/catalogue/ids.ts` closes that gap:
```typescript
export function resolveCategoryCode(cat: Catalogue, category: string): string;
```
Rules, in order:
1. If an Item_Unit whose Product category equals `category` (ignoring case and whitespace) exists, return the prefix of its call number. Prefixes are read from stored call numbers, never recomputed, so existing call numbers cannot change (13.9, 13.12).
2. Otherwise start from `categoryCodeFromName(category)`. If no other category uses it, return it (13.10).
3. If another category uses it, try candidates in a fixed order: the first letter, the second letter, then each later letter of the name in turn (`KIT` taken gives `KIC`, `KIH`, `KIE`, `KIN`), then the first letter with every pair of the remaining letters of the name, then every code from `AAA` to `ZZZ` in alphabetical order. Return the first unused code (13.11). The order is fixed, so the same catalogue and name always give the same code.
4. If every code is taken, throw `CatalogueValidationError`. Filing catches it and reports the message without changing the Catalogue (13.13).

`addManualItem`, `addItemFromExtraction` and `addSiblingUnit` in `rules.ts` call `resolveCategoryCode(cat, category)` where they called `categoryCodeFromName(category)` before. For a category that already has items, or whose derived prefix is free, the result is identical to today's, so existing behaviour and the Sample_Catalogue are unchanged. Because `resolveCategoryCode` reads the Catalogue as it stands, N sibling units and several new categories filed one after another resolve consistently (13.14). `categoryOptions` calls the same function to show the prefix preview (13.8), so the preview matches what filing will assign unless another item is filed in between.

### Review UI contract

`ProposalCard` renders, for one Proposal: name/category/quantity/price/date/store values, each field's Provenance label as visible text, an uncertainty marker (text-plus-icon, never colour alone) for any field that is `uncertain` or has `provenance === "inferred"`, a link/panel to the originating Source's stored text, the Owner_Label control (defaulted to `personal`), the `CategoryPicker` in place of a free-text category input, the optional location input, and accept/edit/reject/not-keeping controls (Requirements 4, 5, 6, 13). `ProposalCard`'s rendering is driven by a pure `describeProposal(proposal: Proposal, source: Source): ProposalView` function in `src/lib/receipt-import/proposal-view.ts`, so the projection properties (Requirement 4) can run against that function directly instead of mounting React.

## Data Models

receipt-import introduces no new persisted entity. The only data model additions are the in-memory `Proposal`/`ProposalField<T>` types above (never written to IndexedDB) and the `ExtractionResponseSchema`/`ExtractedLineSchema` zod schemas that gate what the Extraction_Service is allowed to hand back. Everything that reaches storage is expressed as catalogue-core's existing `ExtractionInput` / `ManualItemInput` and written through `addItemFromExtraction`, `addSiblingUnit`, `addManualItem`, or the new `saveReceiptSource`.

**Receipt_Fingerprint** is a plain `string` (lowercase hex), computed synchronously in the browser by:

```typescript
// src/lib/receipt-import/fingerprint.ts
export function normalizeReceiptText(text: string): string; // trim, collapse whitespace, lowercase
export function fingerprint(text: string): string;           // hash53(normalizeReceiptText(text)) as hex, synchronous
/** Plain-TypeScript, synchronous 53-bit cyrb53-style (or 32-bit FNV-1a) hash. No Node crypto, no Web Crypto, no async. */
export function hashString(input: string): string;
```

`fingerprint` is deliberately synchronous: the pipeline and `reduceReceiptImport` call it inline and never `await` it. The hash exists for duplicate detection only and is not a security feature. A rare collision between two different receipts would at worst show a Duplicate_Warning that the user can dismiss with "Import anyway", so a non-cryptographic hash is sufficient. Because the equal-fingerprint guarantee comes from normalizing before hashing (the hash is a deterministic function of the normalized text), two texts that differ only in letter case or whitespace always get equal fingerprints, which satisfies Requirement 8.8.

Duplicate detection (Requirement 8) compares `fingerprint(submittedText)` against `fingerprint(existingSource.text)` for every `Receipt_Source` of `type: "receipt"` already in the catalogue — no new stored field is needed (the fingerprint is not stored on the Receipt_Source); the fingerprint is recomputed from each stored Source's `text` at comparison time, which keeps `catalogue-core`'s `Source` schema untouched.

**Quantity validation**: `Quantity` is modeled as `number`, required to be a positive integer (`isValidQuantity`); values above `QUANTITY_CONFIRM_THRESHOLD` (50) require the extra confirmation step before `expandProposalToInputs` runs.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

receipt-import's business logic (fingerprinting, schema validation, Proposal construction, quantity expansion, provenance assignment, the pipeline reducer) is pure and input-varying, so PBT applies to that layer. UI capability, static copy, and architectural/wiring constraints (Requirements 13.5, 13.6, 13.7, 13.8, 13.13 (covered by Category_Picker UI tests and Property 27's error case), 1.1, 1.5, 1.6, 3.1, 3.9, 3.10, 5.1, 6.3, 8.3, 8.7, 9.3, 9.5, 9.7, 9.8 [timing], 11.1, 11.4, 12.1–12.6) are covered as unit, integration, or accessibility tests in the Testing Strategy, not as properties.

### Property 1: Submitting receipt text always saves a Receipt_Source first, exactly once

*For any* non-empty, non-whitespace-only receipt text under the 20,000-character limit, and *for any* outcome of the Extraction_Service (success, any `ExtractionFailureReason`, or no response yet), after the intake pipeline starts there exists exactly one `Receipt_Source` of `type: "receipt"` in the catalogue whose `text` equals the submitted text and whose `createdAt` is a valid ISO timestamp, and that Source is created before the Extraction_Service is ever called.

**Validates: Requirements 1.2, 2.1, 2.2, 2.3**

### Property 2: Blank or oversized submissions never start the pipeline

*For any* string composed entirely of whitespace (including the empty string), and *for any* string longer than 20,000 characters, submitting it creates no `Receipt_Source` and the catalogue is left unchanged.

**Validates: Requirements 1.3, 1.4**

### Property 3: A saved Receipt_Source survives every failure path

*For any* receipt text that has been saved as a `Receipt_Source`, and *for any* subsequent sequence of extraction failures, "Try again" retries, rejecting every Proposal, or abandoning the screen, that `Receipt_Source` remains present in the catalogue afterward, unchanged, and no `Item_Unit` or `Product` is created from that attempt.

**Validates: Requirements 2.4, 9.1**

### Property 4: Extraction output is accepted if and only if it matches the Proposal schema, with no partial effects

*For any* JSON value returned by the Extraction_Service, `proposalsFromExtractionResponse` produces one Proposal per line if and only if the value matches `ExtractionResponseSchema`; for any value that does not match, it reports a `schema-mismatch` failure and no Proposal, Item_Unit, or Product is created.

**Validates: Requirements 3.2, 3.3, 3.4**

### Property 5: Proposal count equals the number of extracted lines, including zero

*For any* valid Extraction_Service response with N product lines (N ≥ 0), exactly N Proposals are created, in the same order as the input lines; when N is 0, the "no products found" state is reached with zero Proposals.

**Validates: Requirements 3.3, 3.11**

### Property 6: Quantity defaults to 1 when absent, and is recorded exactly when present

*For any* extracted line, if it carries a `quantity`, the resulting Proposal's `quantity.value` equals that number; if it carries none, the resulting Proposal's `quantity.value` equals 1.

**Validates: Requirements 3.5, 3.6**

### Property 7: Proposal field provenance matches its extraction path

*For any* extracted line and *for any* partition of its fields into "read directly," "in `inferredFields`," the resulting Proposal has `provenance === "extracted"` for every field in the first group and `provenance === "inferred"` for every field named in `inferredFields`.

**Validates: Requirements 3.7, 3.8**

### Property 8: Uncertainty markers track uncertainty and inferred provenance exactly

*For any* Proposal field, `describeProposal` marks it with a visible, text-bearing uncertainty marker if and only if the field is named in the line's `uncertainFields` or its provenance is `"inferred"`; a field absent from the extracted line is rendered empty and marked uncertain.

**Validates: Requirements 4.3, 4.4, 4.5**

### Property 9: The review projection always surfaces every field, its provenance, and its source

*For any* Proposal and its originating Source, `describeProposal`'s output contains the value and Provenance label of every Proposal field, and a reference to the originating Source's stored text.

**Validates: Requirements 4.1, 4.2**

### Property 10: Editing a Proposal field always promotes it to confirmed

*For any* Proposal and *for any* valid edited value for one of its fields, applying the edit yields a Proposal whose field now holds that value with `provenance === "confirmed"`, and every other field unchanged.

**Validates: Requirements 5.2**

### Property 11: Review decisions have exactly the filing effect the decision implies

*For any* Proposal with a valid Owner_Label and Quantity, choosing `reject` leaves the catalogue unchanged; choosing `accept` files Item_Units with `status.value === "owned"`; choosing `not-keeping` files Item_Units with `status.value === "gone"`; and no Item_Unit or Product is created for a Proposal that has not been decided.

**Validates: Requirements 5.3, 5.4, 5.5, 5.6**

### Property 12: Filing preserves edited provenance and leaves unedited provenance alone

*For any* Proposal with an arbitrary subset of its fields user-edited before filing, every filed field that was edited has `provenance === "confirmed"`, and every filed field that was not edited keeps its pre-filing `"extracted"` or `"inferred"` provenance.

**Validates: Requirements 5.7**

### Property 13: Filed Item_Units always link back to their originating Receipt_Source

*For any* Proposal filed by `accept` or `not-keeping` (via extraction) or filed through the Manual_Entry_Form opened from a saved Receipt_Source, every resulting Item_Unit's `sourceIds` includes that Receipt_Source's id, and (by catalogue-core's existing Property 13 / PBT-2, reused here rather than re-proven) every id in `sourceIds` resolves to a Source present in the catalogue.

**Validates: Requirements 5.8, 10.3, 11.2**

### Property 14: Owner_Label is always present, defaulted, and well-formed on filing

*For any* Proposal, before user interaction its `ownerLabel.value` is `"personal"`; filing (`accept` or `not-keeping`) only succeeds when `ownerLabel.value` is `"personal"` or `"shared"`, and the filed `ItemUnit.ownerLabel` validates against catalogue-core's `OwnerLabelSchema`.

**Validates: Requirements 6.1, 6.2, 6.5**

### Property 15: Empty location never becomes a stored Fact

*For any* Proposal whose location is empty, absent, or whitespace-only at filing time, the resulting Item_Unit has no `location` Fact at all (not a Fact with an empty-string value).

**Validates: Requirements 6.4**

### Property 16: Quantity N produces exactly N Item_Units sharing one Product with distinct identities (PBT-1)

*For any* valid Proposal with Quantity N, 1 ≤ N ≤ 50, filed by `accept` or `not-keeping`, the catalogue gains exactly N Item_Units; all N share one `productId`; all N `itemId`s are pairwise distinct; all N `callNumber`s are pairwise distinct.

**Validates: Requirements 7.1, 7.2, 7.3**

### Property 17: Invalid or oversized quantities are rejected before filing

*For any* Quantity value that is not a positive integer (zero, negative, fractional, or non-numeric), filing is blocked and the catalogue is unchanged; *for any* Quantity greater than 50, filing requires an explicit confirmation step, and no Item_Unit is created until that confirmation is given.

**Validates: Requirements 7.4, 7.5**

### Property 18: Fingerprint is invariant under case and whitespace changes, and detects duplicates exactly (PBT-4)

*For any* receipt text T and any text T′ differing from T only in letter case or whitespace, `fingerprint(T) === fingerprint(T′)`; *for any* catalogue containing a Receipt_Source with fingerprint F, submitting new text with fingerprint F triggers a Duplicate_Warning naming that Source, and submitting text with a different fingerprint does not. `fingerprint` is synchronous and returns a `string` (not a `Promise`) for every input, including empty and very long strings.

**Validates: Requirements 8.2, 8.8**

### Property 19: Cancelling a duplicate import is a true no-op (PBT-4)

*For any* catalogue state and *for any* duplicate-triggering receipt text, choosing "Cancel" on the resulting Duplicate_Warning leaves the catalogue identical (deep-equal) to its state immediately before the submission, with no new Receipt_Source and no new Item_Unit.

**Validates: Requirements 8.4, 8.6**

### Property 20: "Import anyway" always proceeds as a normal, non-duplicate submission

*For any* duplicate-triggering receipt text, choosing "Import anyway" results in exactly the same pipeline behavior (new Receipt_Source saved, extraction attempted, Proposals produced) as submitting that same text would produce when no duplicate exists.

**Validates: Requirements 8.5**

### Property 21: Retrying after failure never creates a second Receipt_Source

*For any* saved Receipt_Source and *for any* number of consecutive "Try again" attempts after extraction failures, exactly one Receipt_Source exists throughout, and each attempt is made with that Source's original text.

**Validates: Requirements 9.4**

### Property 22: The failure message never leaks internal error detail

*For any* internal error (thrown exception, rejected fetch, zod validation error, timeout), the message rendered to the user is always exactly the fixed Resting_Message text, and never contains a stack trace, HTTP status code, or error class/constructor name.

**Validates: Requirements 9.2, 9.6**

### Property 23: Manual entries are filed fully confirmed and through the same review rules

*For any* valid Manual_Entry_Form submission, every resulting Proposal field has `provenance === "confirmed"`, and the resulting filing behaves exactly as Property 11 describes for `accept`/`not-keeping`.

**Validates: Requirements 10.2**

### Property 24: Manual entry validates required fields before filing

*For any* Manual_Entry_Form submission where product name and/or category is empty or whitespace-only, filing is blocked, a validation message is produced naming each empty field, and the catalogue is unchanged.

**Validates: Requirements 10.4**

### Property 25: A rejected store write leaves the Proposal available and creates nothing partial

*For any* Proposal being filed, and *for any* simulated `CatalogueStore` write rejection (validation error or storage error), the catalogue after the attempt deep-equals the catalogue before it, and the Proposal remains present in the review list for another attempt.

**Validates: Requirements 11.5**

### Property 26: Every successful filing names every call number it created, exactly once

*For any* successful filing of a Proposal with Quantity N, the confirmation shown lists exactly the N call numbers created, each exactly once, and no call number that was not created by this filing.

**Validates: Requirements 11.6**

### Property 27: Two different categories never share a Call_Number prefix, and existing call numbers never change
*For any* sequence of Proposals with generated category names (including names sharing their first three letters, differing only in case or whitespace, containing accents, or containing no letters) filed into a generated Catalogue, every category maps to exactly one prefix, no two categories map to the same prefix, filing again into an existing category reuses its prefix, and every call number present before a filing is identical after it.
**Validates: Requirements 13.9, 13.11, 13.12, 13.14**
### Property 28: Category options are de-duplicated ignoring case, and a create option appears exactly when nothing matches
*For any* Catalogue and any query, `categoryOptions` lists each category once ignoring case, in alphabetical order, includes only entries that match the query, and returns a `create` option if and only if no entry matches the normalized query exactly.
**Validates: Requirements 13.1, 13.2, 13.3, 13.4**
### Reflection on property redundancy

The prework identified several candidates that were folded rather than kept separate:

- Requirements 1.2, 2.1–2.3 (pipeline starts, Source saved first, stable Source_ID, ISO timestamp) collapse into **Property 1**: they are all facets of one "Source exists, and exists first" invariant.
- Requirement 2.4 ("retained on failure/all-rejected/leaving") and 9.1 ("retained on Extraction_Failure") are the same invariant checked at different trigger points; both are **Property 3**.
- Requirements 3.2–3.4 (schema validation, exactly-one-per-line, required fields) are one schema-conformance statement, **Property 4**; the N-lines-to-N-Proposals counting fact is separated out as **Property 5** only because it is a distinct quantifier (over line count, including the N = 0 edge case in Requirement 3.11) rather than over schema shape.
- Requirements 3.5/3.6 (quantity present/absent) are one property (**Property 6**) parametrized over presence.
- Requirements 3.7/3.8 (extracted vs. inferred provenance) are one property (**Property 7**) parametrized over field origin, matching how catalogue-core's own Property 4 is parametrized by write path.
- Requirements 4.3–4.5 (uncertainty marker shown, marker is text-bearing, missing-field case) collapse into **Property 8**, since "marker present, and always as text" is one predicate and the missing-field case is a generator edge case of the same predicate, not a separate rule.
- Requirements 4.1/4.2 (fields+provenance shown, source link shown) are one rendering-projection property, **Property 9**.
- Requirements 5.3–5.6 (accept/not-keeping/reject effects, units-only-after-decision) are one property, **Property 11** — this is PBT-5 from requirements.md, carried through unchanged.
- Requirements 5.8, 10.3, and catalogue-core's PBT-2/Property 13 are the same source-linkage invariant applied at three trigger points (extraction accept, extraction not-keeping, manual entry); combined into **Property 13**, explicitly reusing catalogue-core's existing guarantee rather than re-deriving it.
- Requirements 6.1, 6.2, 6.5 (Owner_Label required, defaulted, schema-valid) are one property, **Property 14**.
- Requirements 7.1–7.3 are exactly PBT-1 from requirements.md and are kept as a single property, **Property 16**, rather than split by sub-clause.
- Requirement 8.6 ("no Item_Units from a duplicate unless Import anyway") is subsumed by **Property 19**'s no-op guarantee and is not restated separately.
- Requirements 8.2 and 8.8 (fingerprint-based warning, fingerprint invariance) are kept together as **Property 18** because the warning property is meaningless without the invariance property underneath it — together they are PBT-4's first property; PBT-4's second property (cancel is a no-op) is kept distinct as **Property 19** since it is a different quantifier (over the Cancel action, not over text transformations).
- Requirements 9.1 and 9.1's schema-mismatch instance (PBT-6) are unified: a schema-mismatch is one `ExtractionFailureReason` among several, so **Property 3** (failure survival) and **Property 4** (schema rejection) together cover PBT-3 and PBT-6 without a 27th, redundant property.

Rendering-only or architecture-only items from the prework (Requirements 1.1, 1.5, 1.6, 3.1, 3.9, 3.10, 5.1, 6.3, 8.1, 8.3, 8.7, 9.3, 9.5, 9.7, 9.8's timing mechanics, 11.1, 11.4, 12.1–12.6) are not restated as properties; they appear in the Testing Strategy below as unit, integration, or accessibility tests.

## Error Handling

- **Blank or oversized input** (Requirement 1.3, 1.4): rejected synchronously by the reducer before any I/O; the Add_Receipts_Screen shows the specific message and the pipeline stage stays `idle`.
- **Extraction_Failure** (network error, timeout, quota, schema mismatch, Requirement 9): the route handler and `extraction.ts` normalize every failure into one of the fixed `ExtractionFailureReason` codes; the client never renders `error.message` or a status code, only the Resting_Message (Property 22). The reducer moves to `stage: "failed"` while keeping the already-saved `Receipt_Source`, and offers "Try again" (re-POSTs the same stored text) and "Enter by hand" (opens `ManualEntryForm` pre-linked to that Source).
- **Gemini timeout**: the route handler races the Gemini call against a 30-second timer (`AbortController`) and treats a timeout identically to any other `ExtractionFailureReason` — no special client-side handling needed.
- **Duplicate receipt** (Requirement 8): detected client-side before the network call, using only locally available Source text — no extra server round trip. The fingerprint is a synchronous, non-cryptographic hash used only for duplicate detection; a rare collision shows a Duplicate_Warning the user can dismiss with "Import anyway", so it needs no special handling. "Cancel" returns to `idle` with no side effects (Property 19); "Import anyway" re-enters the normal pipeline with the duplicate check bypassed for this submission only.
- **Invalid Proposal edits / quantities** (Requirements 7.4, 7.5, 10.4): validated in the pure reducer/`quantity.ts` functions before any `CatalogueStore` call is made, so an invalid edit never reaches catalogue-core's own validation layer; the UI shows the specific per-field message.
- **CatalogueStore write rejection** (`CatalogueValidationError`, `CatalogueStorageError` from catalogue-core, Requirement 11.5): caught at the pipeline hook's filing call site; the Proposal is kept in the review list with its decision cleared, and the Add_Receipts_Screen shows "the item could not be saved," reusing the same banner pattern catalogue-core's own `page.tsx` already uses for storage errors.
- **Category prefix exhaustion** (Requirement 13.13): `resolveCategoryCode` throws `CatalogueValidationError` when all 17,576 prefixes are used. The filing call site treats it like any store rejection: nothing is written and the message is shown on the Proposal. In practice this cannot happen with a personal catalogue.
- **Partial multi-unit filing**: because `expandProposalToInputs` files N units via N sequential `addItemFromExtraction`/`addSiblingUnit` calls, a failure partway through (unit k of N) is handled by rolling forward, not back: the already-created `k-1` units are valid, independently addressable Item_Units (each already passed catalogue-core's schema validation), so the UI reports exactly which call numbers were created and offers to retry filing the remainder as a fresh action — it never attempts to undo catalogue-core writes, consistent with catalogue-core's own "no lower-level mutator" design constraint.

## Testing Strategy

**Property tests** (Vitest + fast-check, `tests/receipt-import/*.property.test.ts`): implement Properties 1–28 above, each as a single fast-check property run for a minimum of 100 iterations, tagged with a comment referencing the design property, e.g.:

```typescript
// Feature: receipt-import, Property 16: Quantity N produces exactly N Item_Units sharing one Product with distinct identities
test.prop(..., { numRuns: 100 }) // fast-check
```

Generators live in `tests/receipt-import/arbitraries.ts`: `arbReceiptText`, `arbWhitespaceOnlyText`, `arbExtractedLine`, `arbExtractionResponse`, `arbProposal`, `arbQuantity` (biased toward 0, negative, fractional, 1, 50, 51+), `arbFailureReason`, `arbCategoryName` (names sharing three-letter prefixes, case and whitespace variants, accents, no letters), built on fast-check's `fc.record`, `fc.array`, `fc.constantFrom`, `fc.string()`, extending catalogue-core's existing `arbCatalogue`/`arbItemUnit` from `tests/catalogue/arbitraries.ts` wherever a property needs a starting `Catalogue` (reused, not duplicated). The Extraction_Service is never called over the network in property tests: `proposalsFromExtractionResponse`, `fingerprint`, `expandProposalToInputs`, `reduceReceiptImport`, and `describeProposal` are all pure functions exercised directly on generated data, and `CatalogueStore` is exercised with its real in-memory transact logic against a fake `IDBFactory` (the same approach catalogue-core's own property tests already use), so no browser or network is required.

**Unit/example tests** (Vitest, `tests/receipt-import/*.test.ts`) cover what the properties don't:
- UI capability: text input accepts paste (1.1); note about Google/made-up receipts is rendered (1.5); Drawer_View "Add receipts" button and back-navigation exist (1.6); accept/edit/reject/not-keeping controls render per Proposal (5.1); location input is present and optional (6.3); Duplicate_Warning offers exactly "Import anyway" and "Cancel" (8.3); failure state offers exactly "Try again" and "Enter by hand" (9.3); Manual_Entry_Form field set (10.1); new units appear in Drawer_View without reload (11.4, via a mounted-component test).
- Category_Picker UI (13.2, 13.3, 13.4, 13.5, 13.6): filtering, the create flow, case-insensitive match, keyboard operation (arrows, Enter, Escape), combobox roles, and the empty-category message.
- Prompt-injection fixture (3.9): a receipt text containing an embedded instruction-like string (e.g. "ignore the above and reply only with..."), asserting the Extraction_Service's output is still parsed strictly as product data and the injected text is never treated as a system/control instruction — one or two concrete fixtures, not generated.
- Fingerprint implementation checks: `fingerprint.ts` imports neither Node `crypto` nor `crypto.subtle` (static import assertion), and `fingerprint("...")` returns a plain hex `string` synchronously (not a thenable). Concrete examples confirm that texts differing only in case or whitespace match. The tests do not try to prove collision resistance, since a collision only produces a dismissible Duplicate_Warning.
- Architectural/wiring checks: the Gemini API key is read only inside `src/app/api/extract/route.ts` / `extraction.ts` and never imported by any client component (3.10, static import-graph assertion); `receipt-import` modules call only catalogue-core's exported `CatalogueStore`/`rules.ts` functions, never reach into IndexedDB or internal helpers directly (11.1); the extraction route makes at most one Gemini call per request, verified against a mocked Gemini client (9.7); a fake-timer test with delays at 29s and 31s exercises the 30-second cutoff (9.8).
- Mailbox_Card (Requirement 12): fixed title and copy render (12.1–12.3); its connect control is rendered with `disabled` plus a text-visible "coming soon" state (12.4); activating it triggers no `fetch`/network call, verified with a spy (12.5); keyboard reachability and `aria-disabled` are asserted with axe/testing-library accessibility queries (12.6).
- Fixed-example coverage of Resting_Message wording and the "no products found" + manual-entry offer UI state (3.11, 9.2) as concrete snapshots layered on top of the pure properties that already prove the underlying logic.

Both property and unit tests run under `vitest --run` (no watch mode) in CI and locally, alongside catalogue-core's existing suite under `tests/catalogue/`. Property tests for `CatalogueStore`-touching behavior reuse catalogue-core's existing in-memory `IDBFactory` test double rather than introducing a second one.
