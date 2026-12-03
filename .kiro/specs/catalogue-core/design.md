# Design Document

## Overview

catalogue-core is the browser-resident data layer and UI for Booshelf's ownership memory. It owns four responsibilities:

1. **Data model and storage** — a stable, provenance-tracked record of every owned Item_Unit and its Product, persisted in the visitor's browser (IndexedDB) and seeded from a bundled sample catalogue.
2. **Browse and search** — the Drawer_View (card-catalogue grid) and its real-time search filter.
3. **Detail and edit** — the Detail_View (full card) and the confirmation-gated Edit_Modal for Owner_Label, condition, location, and Status.
4. **Portability** — ZIP export (and a test-only ZIP import used to prove the round trip) in the documented `README.md` / `schema.json` / `items/` / `sources/` layout from PRD §9.2.

catalogue-core explicitly does **not** do receipt extraction (`receipt-import`) or AI recommendation logic (`librarian-decision`). Its contract with those features is a small set of pure read/write functions over the catalogue (`addItemFromExtraction`, `getCandidateItems`, `applyConfirmedEdit`, etc.) that those features call — this spec owns the functions and their guarantees, not the callers.

This design follows `tech.md` and `structure.md`: Next.js App Router + TypeScript, Tailwind for styling, IndexedDB for storage, zod for validation, JSZip for export, Vitest + fast-check for tests, and catalogue logic kept in `src/lib/catalogue/` free of React so it is directly unit- and property-testable.

## Architecture

```mermaid
graph TD
    subgraph Browser
        UI[Drawer / Detail / Edit UI<br/>src/app/page.tsx, src/app/item/[id]/*]
        Store["src/lib/catalogue/store.ts<br/>(CatalogueStore — read/write API)"]
        IDB[(IndexedDB)]
        Search["src/lib/catalogue/search.ts"]
        CallNo["src/lib/catalogue/call-number.ts"]
        Export["src/lib/catalogue/export.ts<br/>(JSZip)"]
        Import["src/lib/catalogue/import.ts<br/>(test-only)"]
        Sample["data/sample-catalogue/*.json"]
    end

    UI -->|query/mutate| Store
    Store <-->|persist| IDB
    Store --> Search
    Store --> CallNo
    Store --> Export
    Import --> Store
    Sample -->|first-load seed| Store

    ReceiptImport[receipt-import feature] -->|addItemFromExtraction| Store
    LibrarianDecision[librarian-decision feature] -->|getCandidateItems, getContextFacts| Store
```

Everything lives client-side. There is no server component for catalogue-core (the Next.js server is only used by `receipt-import`/`librarian-decision` for Gemini calls, per `tech.md`). This keeps catalogue-core's core logic pure and synchronous-ish (IndexedDB access is async, but all business rules are pure functions over plain objects that the store wraps).

### Layering

- **`src/lib/catalogue/types.ts`** — TypeScript types + zod schemas for `ItemUnit`, `Product`, `Fact<T>`, `Source`, enums.
- **`src/lib/catalogue/ids.ts`** — Item_ID generation (UUID v4) and Call_Number generation/formatting, pure functions.
- **`src/lib/catalogue/rules.ts`** — pure business-rule functions: `applyConfirmedEdit`, `cancelEdit`, `addManualItem`, `addItemFromExtraction`, `getCandidateItems`, `filterItems` (search). These take and return plain catalogue data — no IndexedDB, no React. This is the module property-based tests target.
- **`src/lib/catalogue/store.ts`** — the `CatalogueStore`: wraps `rules.ts` functions with IndexedDB persistence, exposes an async API (`getCatalogue()`, `addManualItem()`, `confirmEdit()`, `search()`, `getCandidates()`) and seeds from the sample catalogue on first load.
- **`src/lib/catalogue/export.ts` / `import.ts`** — pure functions `exportZip(catalogue: Catalogue): Uint8Array` and `importZip(bytes: Uint8Array): Catalogue`, independent of IndexedDB, so they can be property-tested directly on in-memory data (per requirements.md's PBT framing).
- **UI components** (`src/components/IndexCard.tsx`, `src/components/CardDrawer.tsx`, `src/components/CallNumber.tsx`, `src/app/item/[id]/page.tsx`, `src/components/EditModal.tsx`) consume the store via a small React hook (`useCatalogue()`).

## Components and Interfaces

### Data flow for the four PRD-facing surfaces

**Drawer_View** (`src/app/page.tsx`): on mount calls `store.getCatalogue()` (which seeds sample data on first run per Requirement 9), renders one `IndexCard` per item, and re-renders a filtered subset via `rules.filterItems(items, query)` as the user types in the search box (Requirement 7).

**Detail_View** (`src/app/item/[id]/page.tsx`): looks up one item + its product by Item_ID, renders every `Fact` with its `Provenance` label, every `Care_Link`, and every `Source` reference (Requirement 8). Clicking a source reference opens the source's stored text (or "Added by hand" for `manual-entry`) (Requirement 3.6).

**Edit_Modal** (`src/components/EditModal.tsx`): opened from Detail_View for one of the four editable fields. Flow: user changes value → modal shows before/after confirmation → on confirm, calls `store.confirmEdit(itemId, field, newValue)` which runs `rules.applyConfirmedEdit` and persists; on cancel, calls nothing and the store is untouched (Requirement 4).

**Export** (triggered from Drawer_View toolbar): `store.getCatalogue()` → `export.exportZip(catalogue)` → browser download via a Blob URL (Requirement 10). Import exists only as `import.importZip(bytes)` called from tests (Requirement 10.11).

### Key interfaces (TypeScript)

```typescript
// src/lib/catalogue/types.ts
export type Provenance = "extracted" | "inferred" | "confirmed";
export type Status = "owned" | "lent-out" | "broken" | "gone";
export type OwnerLabel = "personal" | "shared";
export type SourceType = "receipt" | "manual-entry" | "sample-data";

export interface Fact<T> {
  value: T;
  provenance: Provenance;
}

export interface Source {
  sourceId: string;
  type: SourceType;
  text?: string;       // extracted/pasted text, or undefined for binary-only
  binaryRef?: string;  // reference to stored image blob, if any
  createdAt: string;   // ISO timestamp
}

export interface Product {
  productId: string;
  name: Fact<string>;
  category: Fact<string>;
  careLinks: Fact<string>[]; // URLs
  keywords: Fact<string[]>;
}

export interface ItemUnit {
  itemId: string;          // stable Item_ID (uuid)
  callNumber: string;      // stable Call_Number, e.g. "KIT-0007"
  productId: string;       // reference to Product
  ownerLabel: Fact<OwnerLabel>;
  status: Fact<Status>;
  condition?: Fact<string>;
  location?: Fact<string>;
  sourceIds: string[];     // at least one, Requirement 3.1
  createdAt: string;
}

export interface Catalogue {
  items: ItemUnit[];
  products: Record<string, Product>;
  sources: Record<string, Source>;
}
```

```typescript
// src/lib/catalogue/rules.ts — pure functions, no I/O
export function nextCallNumber(categoryCode: string, existing: Catalogue): string;
export function addManualItem(cat: Catalogue, input: ManualItemInput): Catalogue;
export function addItemFromExtraction(cat: Catalogue, input: ExtractionInput, sourceId: string): Catalogue;
export function applyConfirmedEdit(cat: Catalogue, itemId: string, field: EditableField, newValue: unknown): Catalogue;
export function getCandidateItems(cat: Catalogue): ItemUnit[]; // excludes status "gone"
export function filterItems(items: ItemUnit[], products: Record<string, Product>, query: string): ItemUnit[];
export function markNotKeeping(cat: Catalogue, itemId: string): Catalogue; // sets status gone
```

```typescript
// src/lib/catalogue/export.ts / import.ts — pure, operate on bytes
export function exportZip(cat: Catalogue): Promise<Uint8Array>;
export function importZip(bytes: Uint8Array): Promise<Catalogue>;
```

```typescript
// src/lib/catalogue/store.ts — the only module that touches IndexedDB
export class CatalogueStore {
  getCatalogue(): Promise<Catalogue>;
  addManualItem(input: ManualItemInput): Promise<ItemUnit>;
  addItemFromExtraction(input: ExtractionInput, sourceId: string): Promise<ItemUnit>;
  confirmEdit(itemId: string, field: EditableField, newValue: unknown): Promise<ItemUnit>;
  search(query: string): Promise<ItemUnit[]>;
  getCandidates(): Promise<ItemUnit[]>;
  exportZip(): Promise<Uint8Array>;
}
```

`receipt-import` calls `addItemFromExtraction`; `librarian-decision` calls `getCandidates` and reads `Fact`/`Provenance` off items it's given. Neither feature is allowed to call `confirmEdit` except through a user-driven Edit_Modal action — enforced by not exporting any lower-level mutator that bypasses the confirmation step (Requirement 4.6).

## Data Models

Validation is enforced with zod schemas mirroring the types above, colocated in `src/lib/catalogue/types.ts`:

```typescript
export const ProvenanceSchema = z.enum(["extracted", "inferred", "confirmed"]);
export const StatusSchema = z.enum(["owned", "lent-out", "broken", "gone"]);
export const OwnerLabelSchema = z.enum(["personal", "shared"]);

export const FactSchema = <T extends z.ZodTypeAny>(value: T) =>
  z.object({ value, provenance: ProvenanceSchema });

export const CallNumberSchema = z.string().regex(/^[A-Z]{3}-\d{4}$/);
```

Every value written to the store is parsed through these schemas before persisting; a failed parse throws and the write is rejected (backs Requirement 2.7, 5.1, 6.1).

**IndexedDB layout**: one object store `catalogue` holding a single document `{ items, products, sources }` keyed by a constant key (the catalogue is small — PRD caps browsing correctness at 500 items — so a single blob read/write per operation is simpler than per-item stores, and matches "no database" framing in `tech.md`). The store module is the only place that knows this; `rules.ts` only ever sees the parsed `Catalogue` object.

**Sample catalogue**: bundled as static JSON under `data/sample-catalogue/`, already in `ItemUnit`/`Product`/`Source` shape with all facts at `provenance: "confirmed"` and every item referencing a shared `sample-data` source (Requirement 9). `CatalogueStore.getCatalogue()` checks IndexedDB on first call; if empty, it loads and persists this fixture verbatim; if non-empty, it is left untouched.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

catalogue-core is dominated by pure data-transformation logic (`rules.ts`, `export.ts`/`import.ts`, `ids.ts`) with a thin, mostly declarative UI layer, so PBT is appropriate for the core and most of this section targets those pure functions. A few properties also cover rendering as thin "projection" checks (the rendered text contains the expected derived strings); UI capability (fields exist, buttons work) and fixed-fixture checks (sample data content, exact wording) remain unit/example tests in the Testing Strategy below.

### Property 1: Identity is preserved under any sequence of edits

*For any* `ItemUnit` and *for any* sequence of valid field edits (owner label, condition, location, status) applied via `applyConfirmedEdit`, the item's `itemId` and `callNumber` after all edits equal its `itemId` and `callNumber` before any edit.

**Validates: Requirements 1.1, 1.2, 1.4**

### Property 2: Call numbers are always well-formed

*For any* category code (3 uppercase letters) and *for any* catalogue state, `nextCallNumber` returns a string matching `^[A-Z]{3}-\d{4}$`.

**Validates: Requirements 1.5**

### Property 3: Item_ID and Call_Number are unique within a catalogue

*For any* sequence of `addManualItem` / `addItemFromExtraction` calls starting from any valid catalogue (including the empty catalogue and the sample catalogue), no two items in the resulting catalogue share an `itemId`, and no two items share a `callNumber`.

**Validates: Requirements 1.6, 1.7**

### Property 4: Fact write paths assign the correct provenance

*For any* value written via the extraction path, the resulting `Fact.provenance` is `"extracted"`; *for any* value written via the inference path, the resulting `Fact.provenance` is `"inferred"`; *for any* value written via `applyConfirmedEdit`, the resulting `Fact.provenance` is `"confirmed"`.

**Validates: Requirements 2.2, 2.3, 2.4**

### Property 5: Confirming an edit always promotes provenance to confirmed

*For any* `ItemUnit` with an editable `Fact` whose provenance is `"extracted"` or `"inferred"`, applying `applyConfirmedEdit` to that fact (with any valid new value, including the same value) results in a fact whose provenance is `"confirmed"`.

**Validates: Requirements 2.5, 4.3**

### Property 6: Cancelling an edit is a no-op

*For any* `Catalogue` and *for any* proposed edit, if the edit is cancelled rather than confirmed, the catalogue after the cancellation deep-equals the catalogue before the edit was proposed.

**Validates: Requirements 4.4**

### Property 7: Confirmed edits are immediately visible to reads

*For any* `Catalogue`, *for any* confirmed edit via `applyConfirmedEdit`, reading the item back (via `getCatalogue`/`getCandidates`/direct lookup) reflects the new value and `"confirmed"` provenance.

**Validates: Requirements 4.5**

### Property 8: Enum fields reject invalid values and accept valid ones

*For any* string, parsing it as a `Provenance`, `Status`, or `OwnerLabel` succeeds if and only if the string is one of that field's permitted values.

**Validates: Requirements 2.7, 5.1, 6.1**

### Property 9: Candidate lists never include "gone" items, and include every other item

*For any* `Catalogue` with an arbitrary mix of item statuses, `getCandidateItems` returns exactly the subset of items whose status is not `"gone"`.

**Validates: Requirements 5.3**

### Property 10: Marking "not keeping" always results in status gone

*For any* item being reviewed with a "not keeping" flag set, the item saved by `markNotKeeping` has `status.value === "gone"`.

**Validates: Requirements 5.4**

### Property 11: Optional fields round-trip through the store

*For any* `ItemUnit` with `condition` and/or `location` present or absent, writing it to the store and reading it back preserves presence/absence and value exactly.

**Validates: Requirements 6.3, 6.4**

### Property 12: Search matches are exactly the substring matches, case-insensitively, at any catalogue size up to 500

*For any* `Catalogue` with up to 500 items and *for any* query string, `filterItems` returns exactly the set of items whose product name, category, or any keyword contains the query as a case-insensitive substring — compared against a naive reference filter implementation.

**Validates: Requirements 7.3, 7.4, 7.6**

### Property 13: Every item always has at least one valid source reference (PBT-2 from requirements.md)

*For any* `Catalogue` reachable by any sequence of `addManualItem` / `addItemFromExtraction` operations, every item's `sourceIds` has length ≥ 1, and every id in it exists as a key in `catalogue.sources`.

**Validates: Requirements 3.1, 3.5, 11.2**

### Property 14: Manual items without a supplied source get a synthetic manual-entry source

*For any* manual item input that does not include a source, `addManualItem` creates exactly one new `Source` with `type: "manual-entry"` and links it as that item's sole source.

**Validates: Requirements 3.4**

### Property 15: Sample-catalogue seeding never overwrites existing data

*For any* non-empty `Catalogue` already present in storage, calling the seed-on-load routine leaves that catalogue byte-for-byte unchanged.

**Validates: Requirements 9.5**

### Property 16: Export always produces the required top-level archive structure

*For any* `Catalogue` (including the empty catalogue), `exportZip` produces an archive whose entries include `README.md`, `schema.json`, and at least the `items/` and `sources/` directory prefixes.

**Validates: Requirements 10.2**

### Property 17: Exported item files are in exact 1:1 correspondence with items, named by call number

*For any* `Catalogue`, the set of file names under `items/` in the exported archive equals exactly `{ "${item.callNumber}.md" for item in catalogue.items }`, with no duplicates and no extras.

**Validates: Requirements 10.5**

### Property 18: Every exported item file contains all of that item's facts, provenance labels, and a notes section

*For any* `ItemUnit`, the generated markdown for that item contains, in a structured header section, every fact value and its provenance label, followed by a separate notes section.

**Validates: Requirements 10.6**

### Property 19: Exported sources are in exact correspondence with referenced sources

*For any* `Catalogue`, the set of files under `sources/` in the exported archive corresponds exactly to the sources referenced by at least one item; a source with no binary content is exported as a `.txt` file.

**Validates: Requirements 10.7, 10.8**

### Property 20: Export → import round trip is lossless (PBT-1 from requirements.md)

*For any* `Catalogue`, `importZip(exportZip(C))` produces a catalogue `C′` with the same number of items as `C`, where for every item in `C` there is a corresponding item in `C′` with the same `itemId`, `callNumber`, deep-equal facts, and deep-equal `sourceIds`, and where `C′.sources` has the same set of source ids as `C.sources`.

**Validates: Requirements 10.10, 11.1**

### Reflection on property redundancy

Several candidate properties from the prework were folded to avoid redundancy:

- Item_ID stability (1.1) and Call_Number stability (1.2) under edits were merged into **Property 1**, since both are checked by the same "edit preserves identity" traversal.
- The three provenance-by-write-path rules (2.2, 2.3, 2.4) were merged into **Property 4**, parametrized by write path, rather than three near-identical properties.
- Uniqueness of `itemId` and uniqueness of `callNumber` (1.6, 1.7) were merged into **Property 3**, since both are uniqueness invariants over the same catalogue-construction traversal.
- The three enum-validation rules (Provenance 2.7, Status 5.1, Owner_Label 6.1) were merged into **Property 8**, parametrized by enum type.
- Requirement 7.6 ("works up to 500 items") was folded into **Property 12** by biasing the generator's size parameter up to 500 rather than writing a separate large-catalogue property — it is the same correctness statement at a larger scale, not a different one.
- Source-linkage invariant (3.1) and source-not-deleted-while-referenced (3.5) were merged into **Property 13**, since both reduce to "every item's sourceIds are always valid and non-empty" when checked after every catalogue-mutating operation.
- The PBT-1 and PBT-2 properties already specified in requirements.md are carried through unchanged as **Property 20** and **Property 13** respectively, rather than re-derived as separate properties.

Lightweight rendering-projection properties considered in prework (2.6 detail view shows provenance, 7.1 card shows call number/name/category/status, 8.1 detail shows all facts, 8.2 care links as anchors) were judged lower value as PBT: they are thin pass-through rendering of already-property-tested data, so they are covered as example/snapshot tests in the Testing Strategy instead, keeping the property suite focused on logic with real input-dependent behavior.

## Error Handling

- **Validation failures** (zod parse errors on Fact/Status/OwnerLabel/CallNumber/Item shape): the store rejects the write, throws a typed `CatalogueValidationError`, and leaves prior state untouched. UI surfaces this as an inline error in the Edit_Modal or Add flow; it is never silently swallowed.
- **IndexedDB unavailable or write failure** (private browsing, quota exceeded): `CatalogueStore` methods reject with `CatalogueStorageError`; the Drawer_View shows a dismissible banner ("Your changes couldn't be saved — try again or check browser storage settings") and keeps the last successfully loaded in-memory state so the UI doesn't go blank.
- **Missing or orphaned references**: if an `ItemUnit.productId` or a `sourceIds` entry doesn't resolve (e.g. corrupted storage), the Detail_View renders a visible "data issue" placeholder for that field rather than throwing, and logs the inconsistency; `rules.ts` functions that would introduce such an orphan (e.g. deleting a still-referenced source) refuse the operation and return the catalogue unchanged (Requirement 3.5).
- **Export failures** (JSZip generation error, e.g. out of memory on very large catalogues): `exportZip` rejects with `CatalogueExportError`; the UI shows a retry affordance and does not trigger a partial/corrupt download.
- **Import failures** (malformed ZIP, schema mismatch) — relevant to tests exercising Requirement 10.10/11.1: `importZip` rejects with `CatalogueImportError` carrying the specific schema violation; it never returns a partially-populated catalogue.
- **Concurrent edit confirm vs. cancel race**: the Edit_Modal disables further input between confirm-click and store resolution, so only one of confirm/cancel can apply per edit session — avoids a torn state where both a write and a no-op could interleave.

## Testing Strategy

**Property tests** (Vitest + fast-check, `tests/catalogue/*.property.test.ts`): implement Properties 1–20 above, each as a single fast-check property run for a minimum of 100 iterations, tagged in a comment referencing the design property, e.g.:

```typescript
// Feature: catalogue-core, Property 3: Item_ID and Call_Number are unique within a catalogue
test.prop iterations: 100 (fast-check default `numRuns: 100` or higher)
```

Generators live in `tests/catalogue/arbitraries.ts`: `arbItemUnit`, `arbCatalogue(sizeRange)`, `arbEditableField`, `arbExtractionInput`, etc., built from fast-check's `fc.record`, `fc.array`, `fc.constantFrom` (for enums), and `fc.string()`/`fc.uuid()` for identifiers. `arbCatalogue` supports a size parameter so Property 12 can be run at sizes up to 500 per Requirement 7.6.

**Unit/example tests** (Vitest, `tests/catalogue/*.test.ts`) cover what properties don't, per the dual-testing approach:
- UI capability: Edit_Modal exposes all four editable fields (4.1); Status editable to all four values (5.2); Owner_Label editable (6.2); Drawer_View card renders call number/name/category/status badge (7.1); Detail_View renders provenance labels (2.6), care links as anchors (8.2) including the zero-care-links placeholder (8.5), source references (3.3, 8.3), and provides an edit entry point (8.4).
- Fixed-fixture checks against the actual bundled sample data: ~15 items across several categories with at least one lent-out/broken/gone item and only generic, real-brand-free care links (9.2); all sample facts `confirmed` (9.3); all sample items reference a `sample-data` source (9.4).
- Concrete interaction examples: clicking a source reference shows its text or "Added by hand" (3.6); clicking a card navigates to that item's Detail_View (7.5); confirmation step displays the specific before/after pair for one example edit (4.2).
- Architectural boundary test: proposing an edit without calling the confirm handler does not mutate the store (4.6) — asserts that no AI-conversation code path has access to any store mutator other than the ones gated by Edit_Modal confirmation.
- Error paths: validation rejection surfaces an error and leaves state untouched; simulated IndexedDB failure shows the storage-error banner; corrupted/orphaned reference renders a placeholder instead of throwing.

Both property and unit tests run under `vitest --run` (no watch mode) in CI and locally; property tests are kept in pure `src/lib/catalogue/` modules so they run in Node without a browser or IndexedDB polyfill, using plain in-memory `Catalogue` objects.
