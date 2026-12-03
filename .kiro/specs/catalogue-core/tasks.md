# Implementation Plan: catalogue-core

## Overview

Implementation is bottom-up in TypeScript. Pure, React-free logic in `src/lib/catalogue/` comes first (types, ids, search, rules), followed by ZIP export/import, the sample catalogue and the IndexedDB-backed store. The React UI (Drawer_View, Detail_View, Edit_Modal) comes last and consumes the store through a `useCatalogue()` hook. Each property-based test (Vitest + fast-check, `tests/catalogue/*.property.test.ts`) sits next to the code it checks. Tests run with `vitest --run`.

## Tasks

- [x] 1. Set up dependencies and test tooling
  - Add runtime dependencies `zod` and `jszip` to `package.json`
  - Add dev dependencies `vitest`, `fast-check`, `fake-indexeddb`, `@testing-library/react`, `@testing-library/user-event`, `jsdom`
  - Add `vitest.config.ts` (Node environment by default, jsdom for `*.test.tsx`, `@/` alias to `src/`) and a `"test": "vitest --run"` script
  - Create empty `src/lib/catalogue/` and `tests/catalogue/` directories
  - _Requirements: 11.1, 11.2_

- [x] 2. Define types, schemas and test generators
  - [x] 2.1 Create `src/lib/catalogue/types.ts`
    - Define `Provenance`, `Status`, `OwnerLabel`, `SourceType`, `Fact<T>`, `Source`, `Product`, `ItemUnit`, `Catalogue`, `EditableField`, `ManualItemInput`, `ExtractionInput`
    - Define zod schemas: `ProvenanceSchema`, `StatusSchema`, `OwnerLabelSchema`, `FactSchema`, `CallNumberSchema` (`^[A-Z]{3}-\d{4}$`), plus schemas for `ItemUnit`, `Product`, `Source`, `Catalogue`
    - Define typed errors `CatalogueValidationError`, `CatalogueStorageError`, `CatalogueExportError`, `CatalogueImportError`
    - _Requirements: 1.3, 1.5, 2.1, 2.7, 5.1, 6.1_

  - [ ]* 2.2 Write property test for enum validation
    - **Property 8: Enum fields reject invalid values and accept valid ones**
    - File: `tests/catalogue/enums.property.test.ts`
    - **Validates: Requirements 2.7, 5.1, 6.1**

  - [x] 2.3 Create fast-check arbitraries in `tests/catalogue/arbitraries.ts`
    - Implement `arbItemUnit`, `arbProduct`, `arbSource`, `arbCatalogue(sizeRange)` (referentially valid, up to 500 items), `arbEditableField`, `arbManualItemInput`, `arbExtractionInput`
    - Use `fc.constantFrom` for enums and `fc.uuid()` for identifiers
    - _Requirements: 7.6, 11.1, 11.2_

- [x] 3. Implement pure catalogue logic
  - [x] 3.1 Create `src/lib/catalogue/ids.ts`
    - Implement Item_ID generation (UUID v4) and `nextCallNumber(categoryCode, catalogue)` producing `{CODE}-{4-digit zero-padded}` that never collides with existing call numbers
    - Add a category-name-to-3-letter-code helper
    - _Requirements: 1.1, 1.2, 1.5, 1.6, 1.7_

  - [x] 3.2 Create `src/lib/catalogue/search.ts`
    - Implement `filterItems(items, products, query)`: case-insensitive substring match on product name, category, or any keyword; empty query returns all items
    - _Requirements: 7.3, 7.4, 7.6_

  - [x] 3.3 Create `src/lib/catalogue/rules.ts` (creation and query functions)
    - Implement `addManualItem` (creates a synthetic `manual-entry` Source when none is supplied), `addItemFromExtraction` (facts get `extracted` provenance; inferred facts get `inferred`), `getCandidateItems` (excludes `gone`), `markNotKeeping` (sets status `gone`), and `removeSource` (refuses and returns the catalogue unchanged if any item still references the source)
    - Re-export `nextCallNumber` and `filterItems`
    - Validate all written values with the zod schemas and throw `CatalogueValidationError` on failure
    - _Requirements: 1.3, 2.2, 2.3, 3.1, 3.4, 3.5, 5.3, 5.4, 6.3, 6.4_

  - [x] 3.4 Extend `src/lib/catalogue/rules.ts` with edit functions
    - Implement `applyConfirmedEdit(cat, itemId, field, newValue)` for owner label, condition, location and status: writes the value, sets provenance to `confirmed`, and leaves `itemId` and `callNumber` unchanged
    - Implement `cancelEdit(cat)` returning the catalogue unchanged
    - Do not export any lower-level mutator that bypasses the confirmation step
    - _Requirements: 1.4, 2.4, 2.5, 4.3, 4.4, 4.6_

  - [ ]* 3.5 Write property test for call number format
    - **Property 2: Call numbers are always well-formed**
    - File: `tests/catalogue/call-number.property.test.ts`
    - **Validates: Requirements 1.5**

  - [ ]* 3.6 Write property test for search
    - **Property 12: Search matches are exactly the substring matches, case-insensitively, at any catalogue size up to 500**
    - File: `tests/catalogue/search.property.test.ts`; compare against a naive reference filter, with sizes up to 500
    - **Validates: Requirements 7.3, 7.4, 7.6**

  - [ ]* 3.7 Write property test for uniqueness
    - **Property 3: Item_ID and Call_Number are unique within a catalogue**
    - File: `tests/catalogue/uniqueness.property.test.ts`
    - **Validates: Requirements 1.6, 1.7**

  - [ ]* 3.8 Write property test for source linkage
    - **Property 13: Every item always has at least one valid source reference**
    - File: `tests/catalogue/source-linkage.property.test.ts`; include `removeSource` in the operation sequences
    - **Validates: Requirements 3.1, 3.5, 11.2**

  - [ ]* 3.9 Write property test for synthetic manual-entry sources
    - **Property 14: Manual items without a supplied source get a synthetic manual-entry source**
    - File: `tests/catalogue/manual-source.property.test.ts`
    - **Validates: Requirements 3.4**

  - [ ]* 3.10 Write property test for provenance by write path
    - **Property 4: Fact write paths assign the correct provenance**
    - File: `tests/catalogue/provenance-paths.property.test.ts`
    - **Validates: Requirements 2.2, 2.3, 2.4**

  - [ ]* 3.11 Write property test for candidate filtering
    - **Property 9: Candidate lists never include "gone" items, and include every other item**
    - File: `tests/catalogue/candidates.property.test.ts`
    - **Validates: Requirements 5.3**

  - [ ]* 3.12 Write property test for "not keeping"
    - **Property 10: Marking "not keeping" always results in status gone**
    - File: `tests/catalogue/not-keeping.property.test.ts`
    - **Validates: Requirements 5.4**

  - [ ]* 3.13 Write property test for identity stability
    - **Property 1: Identity is preserved under any sequence of edits**
    - File: `tests/catalogue/identity.property.test.ts`
    - **Validates: Requirements 1.1, 1.2, 1.4**

  - [ ]* 3.14 Write property test for provenance promotion
    - **Property 5: Confirming an edit always promotes provenance to confirmed**
    - File: `tests/catalogue/confirm-provenance.property.test.ts`; include edits that use the same value
    - **Validates: Requirements 2.5, 4.3**

  - [ ]* 3.15 Write property test for cancelled edits
    - **Property 6: Cancelling an edit is a no-op**
    - File: `tests/catalogue/cancel-edit.property.test.ts`
    - **Validates: Requirements 4.4**

  - [ ]* 3.16 Write property test for read-after-write
    - **Property 7: Confirmed edits are immediately visible to reads**
    - File: `tests/catalogue/read-after-edit.property.test.ts`; read back via direct lookup and `getCandidateItems`
    - **Validates: Requirements 4.5**

  - [ ]* 3.17 Write unit tests for rules error paths
    - File: `tests/catalogue/rules.test.ts`
    - Cover invalid enum or call-number input throwing `CatalogueValidationError` with state unchanged, `removeSource` refusal on a referenced source, and edits to a missing item
    - _Requirements: 2.7, 3.5, 5.1, 6.1_

- [x] 4. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 5. Implement ZIP export and import
  - [x] 5.1 Create `src/lib/catalogue/export.ts`
    - Implement `exportZip(catalogue): Promise<Uint8Array>` with JSZip, producing `README.md`, `schema.json` (versioned), `items/{CALL_NUMBER}.md` and `sources/`
    - Item Markdown has a structured front-matter header with every fact and provenance label, followed by a notes section
    - Write sources without binary content as `.txt`; reject with `CatalogueExportError` on failure
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9_

  - [x] 5.2 Create `src/lib/catalogue/import.ts`
    - Implement `importZip(bytes): Promise<Catalogue>`, used by tests only, with no UI entry point
    - Parse `schema.json`, item front matter and sources, validate with zod, and reject with `CatalogueImportError` on malformed input without returning a partial catalogue
    - _Requirements: 10.10, 10.11, 11.1_

  - [ ]* 5.3 Write property test for archive structure
    - **Property 16: Export always produces the required top-level archive structure**
    - File: `tests/catalogue/export-structure.property.test.ts`; include the empty catalogue
    - **Validates: Requirements 10.2**

  - [ ]* 5.4 Write property test for item file naming
    - **Property 17: Exported item files are in exact 1:1 correspondence with items, named by call number**
    - File: `tests/catalogue/export-items.property.test.ts`
    - **Validates: Requirements 10.5**

  - [ ]* 5.5 Write property test for item file content
    - **Property 18: Every exported item file contains all of that item's facts, provenance labels, and a notes section**
    - File: `tests/catalogue/export-item-content.property.test.ts`
    - **Validates: Requirements 10.6**

  - [ ]* 5.6 Write property test for exported sources
    - **Property 19: Exported sources are in exact correspondence with referenced sources**
    - File: `tests/catalogue/export-sources.property.test.ts`; check that text-only sources become `.txt`
    - **Validates: Requirements 10.7, 10.8**

  - [ ]* 5.7 Write property test for the round trip
    - **Property 20: Export → import round trip is lossless**
    - File: `tests/catalogue/roundtrip.property.test.ts`
    - **Validates: Requirements 10.10, 11.1**

  - [ ]* 5.8 Write unit tests for import failures
    - File: `tests/catalogue/import.test.ts`
    - Cover a malformed ZIP and a schema mismatch, both rejected with `CatalogueImportError`
    - _Requirements: 10.10, 10.11_

- [x] 6. Implement the sample catalogue and IndexedDB store
  - [x] 6.1 Create the sample catalogue in `data/sample-catalogue/`
    - Add JSON files in `ItemUnit` / `Product` / `Source` shape with about 15 made-up items across several categories
    - Include at least one `lent-out`, one `broken` and one `gone` item
    - Set every fact to `confirmed` and reference a shared `sample-data` source from every item
    - Use only generic care links that name no real brand
    - _Requirements: 9.1, 9.2, 9.3, 9.4_

  - [ ]* 6.2 Write unit tests for the sample fixture
    - File: `tests/catalogue/sample.test.ts`
    - Cover item count and category spread, status coverage, all facts `confirmed`, `sample-data` source on every item, no brand names in care links, and schema validity
    - _Requirements: 9.2, 9.3, 9.4_

  - [x] 6.3 Create `src/lib/catalogue/store.ts`
    - Implement `CatalogueStore` as the only module that touches IndexedDB (object store `catalogue`, single document under a constant key)
    - Implement `getCatalogue` (seed from the sample catalogue only when storage is empty), `addManualItem`, `addItemFromExtraction`, `confirmEdit`, `search`, `getCandidates` and `exportZip`
    - Delegate to the `rules.ts`, `search.ts` and `export.ts` functions, validate before persisting, and reject with `CatalogueStorageError` on IndexedDB failure
    - Expose a pure `seedIfEmpty(existing, sample)` helper so seeding is testable
    - _Requirements: 4.5, 4.6, 5.3, 9.1, 9.5, 10.1_

  - [ ]* 6.4 Write property test for seeding
    - **Property 15: Sample-catalogue seeding never overwrites existing data**
    - File: `tests/catalogue/seed.property.test.ts`; use `fake-indexeddb`
    - **Validates: Requirements 9.5**

  - [ ]* 6.5 Write property test for optional field persistence
    - **Property 11: Optional fields round-trip through the store**
    - File: `tests/catalogue/optional-fields.property.test.ts`; use `fake-indexeddb`
    - **Validates: Requirements 6.3, 6.4**

  - [ ]* 6.6 Write unit tests for the store
    - File: `tests/catalogue/store.test.ts`
    - Cover first-load seeding, rejected invalid writes leaving state untouched, simulated IndexedDB failure raising `CatalogueStorageError`, and that no mutator is available to AI-driven callers except `confirmEdit`
    - _Requirements: 4.6, 9.1, 9.5_

- [x] 7. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Build the UI
  - [x] 8.1 Create the `useCatalogue()` hook and base card components
    - Add `src/lib/catalogue/useCatalogue.ts` (loads the catalogue, exposes mutations, tracks storage-error state and retains the last good in-memory state)
    - Add `src/components/CallNumber.tsx` and `src/components/IndexCard.tsx` (call number, product name, category, status badge, index-card styling with Tailwind)
    - _Requirements: 5.5, 7.1, 7.2_

  - [x] 8.2 Build the Drawer_View
    - Add `src/components/CardDrawer.tsx` and update `src/app/page.tsx` with a real-time search input using `filterItems`
    - Each card links to `/item/[id]`
    - Add an export button that calls `store.exportZip()` and downloads via a Blob URL, with a retry on `CatalogueExportError`
    - Add a dismissible storage-error banner
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 10.1_

  - [x] 8.3 Build the Detail_View in `src/app/item/[id]/page.tsx`
    - Show every fact of the item and product with its provenance label, owner label, status, and condition and location when present
    - Show care links as labelled anchors, or a placeholder when there are none
    - Show source references that open the source text, or "Added by hand" for `manual-entry`
    - Render a "data issue" placeholder for orphaned references instead of throwing
    - _Requirements: 2.6, 3.3, 3.6, 5.6, 6.5, 8.1, 8.2, 8.3, 8.5_

  - [x] 8.4 Build the Edit_Modal and wire it into the Detail_View
    - Add `src/components/EditModal.tsx` covering owner label, condition, location and status (all four values)
    - Show a before/after confirmation step; confirming calls `store.confirmEdit`, cancelling calls nothing
    - Disable input between confirm and store resolution and show inline validation errors
    - Add the edit entry points to `src/app/item/[id]/page.tsx`
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 5.2, 6.2, 8.4_

  - [ ]* 8.5 Write UI unit tests
    - Files: `tests/catalogue/ui/*.test.tsx`
    - Cover card fields and status badge, search filtering, card navigation, detail provenance labels, care-link anchors and placeholder, source click text, the Edit_Modal before/after step, cancel leaving the store untouched, the storage-error banner, and the orphan placeholder
    - _Requirements: 2.6, 3.6, 4.1, 4.2, 4.4, 5.2, 7.1, 7.5, 8.2, 8.5_

- [x] 9. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from design.md and run at least 100 iterations each
- Unit tests validate specific examples, fixtures, UI behavior and error paths
- Run tests with `npm test` (`vitest --run`), not in watch mode

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1"] },
    { "id": 1, "tasks": ["2.1"] },
    { "id": 2, "tasks": ["2.2", "2.3", "3.1", "3.2"] },
    { "id": 3, "tasks": ["3.3", "3.5", "3.6"] },
    { "id": 4, "tasks": ["3.4", "3.7", "3.8", "3.9", "3.10", "3.11", "3.12"] },
    { "id": 5, "tasks": ["3.13", "3.14", "3.15", "3.16", "3.17"] },
    { "id": 6, "tasks": ["4"] },
    { "id": 7, "tasks": ["5.1", "6.1"] },
    { "id": 8, "tasks": ["5.2", "5.3", "5.4", "5.5", "5.6", "6.2", "6.3"] },
    { "id": 9, "tasks": ["5.7", "5.8", "6.4", "6.5", "6.6"] },
    { "id": 10, "tasks": ["7"] },
    { "id": 11, "tasks": ["8.1"] },
    { "id": 12, "tasks": ["8.2", "8.3"] },
    { "id": 13, "tasks": ["8.4"] },
    { "id": 14, "tasks": ["8.5"] },
    { "id": 15, "tasks": ["9"] }
  ]
}
```
