# Implementation Plan: receipt-import

## Overview

Implementation is bottom-up in TypeScript, reusing `catalogue-core` unchanged apart from two small additive store/rules functions. Pure, React-free logic in `src/lib/receipt-import/` comes first (proposal schema, fingerprint, quantity expansion, proposal view and edits), followed by the pipeline reducer and filing logic, the server-side Extraction_Service route, and finally the `useReceiptImport()` hook and React UI (Add_Receipts_Screen, ProposalCard, ManualEntryForm, DuplicateWarning, MailboxCard). Each property-based test (Vitest + fast-check, `tests/receipt-import/*.property.test.ts`) sits next to the code it checks. Tests run with `vitest --run`. The Gemini API is never called in tests.

## Tasks

- [x] 1. Extend catalogue-core with two additive functions
  - [x] 1.1 Add `saveSource` and `addSiblingUnit` to `src/lib/catalogue/rules.ts`
    - `saveSource(cat, text)` returns `{ next, source }` with a `type: "receipt"` Source, stable Source_ID and ISO `createdAt`; creates no Item_Unit or Product
    - `addSiblingUnit(cat, productId, input, sourceId)` creates one Item_Unit that references an existing Product, reusing `fact(...)` and `nextCallNumber`
    - Validate with the existing zod schemas and throw `CatalogueValidationError` on failure
    - Do not change any existing exported function's behavior
    - _Requirements: 2.1, 2.2, 2.3, 7.2, 7.3, 11.1_

  - [x] 1.2 Add `saveReceiptSource` and `addSiblingUnit` to `src/lib/catalogue/store.ts`
    - Follow the existing transact/validate/persist pattern and reject with `CatalogueStorageError` on IndexedDB failure
    - _Requirements: 2.1, 7.2, 11.1, 11.5_

  - [ ]* 1.3 Write unit tests for the new rules and store methods
    - File: `tests/receipt-import/catalogue-additions.test.ts`; use `fake-indexeddb`
    - Cover Source creation without items or products, sibling unit sharing a productId, distinct itemIds and callNumbers, and invalid input leaving state untouched
    - _Requirements: 2.1, 2.2, 2.3, 7.2, 7.3_

- [x] 2. Define the Proposal schema and test generators
  - [x] 2.1 Create `src/lib/receipt-import/proposal.ts`
    - Define `ExtractedLineSchema`, `ExtractionResponseSchema`, `ProposalField<T>`, `Proposal`, `ExtractionFailureReason`
    - Implement pure `proposalsFromExtractionResponse(raw, sourceId)`: one Proposal per line in order, Quantity defaults to 1, `extracted` provenance for direct fields, `inferred` for `inferredFields`, `ownerLabel` defaults to `personal`, `schema-mismatch` on invalid input, `no-products` on zero lines
    - _Requirements: 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.11, 6.2_

  - [x] 2.2 Create generators in `tests/receipt-import/arbitraries.ts`
    - Implement `arbReceiptText`, `arbWhitespaceOnlyText`, `arbExtractedLine`, `arbExtractionResponse`, `arbProposal`, `arbQuantity` (biased toward 0, negative, fractional, 1, 50, 51+), `arbFailureReason`
    - Reuse `arbCatalogue` and related arbitraries from `tests/catalogue/arbitraries.ts`
    - _Requirements: 3.3, 7.4, 7.5_

  - [ ]* 2.3 Write property test for schema acceptance
    - **Property 4: Extraction output is accepted if and only if it matches the Proposal schema, with no partial effects**
    - File: `tests/receipt-import/schema.property.test.ts`
    - **Validates: Requirements 3.2, 3.3, 3.4**

  - [ ]* 2.4 Write property test for Proposal count
    - **Property 5: Proposal count equals the number of extracted lines, including zero**
    - File: `tests/receipt-import/proposal-count.property.test.ts`
    - **Validates: Requirements 3.3, 3.11**

  - [ ]* 2.5 Write property test for Quantity defaulting
    - **Property 6: Quantity defaults to 1 when absent, and is recorded exactly when present**
    - File: `tests/receipt-import/quantity-default.property.test.ts`
    - **Validates: Requirements 3.5, 3.6**

  - [ ]* 2.6 Write property test for field provenance
    - **Property 7: Proposal field provenance matches its extraction path**
    - File: `tests/receipt-import/proposal-provenance.property.test.ts`
    - **Validates: Requirements 3.7, 3.8**

- [x] 3. Implement the receipt fingerprint
  - [x] 3.1 Create `src/lib/receipt-import/fingerprint.ts`
    - Implement `normalizeReceiptText`, `hashString` (synchronous cyrb53-style or FNV-1a hash in plain TypeScript, hex output) and `fingerprint`
    - No Node `crypto`, no `crypto.subtle`, no async
    - _Requirements: 8.1, 8.8_

  - [ ]* 3.2 Write property test for fingerprint invariance
    - **Property 18: Fingerprint is invariant under case and whitespace changes, and detects duplicates exactly**
    - File: `tests/receipt-import/fingerprint.property.test.ts`; include empty and very long strings, and check that the result is a string, not a thenable
    - **Validates: Requirements 8.2, 8.8**

  - [ ]* 3.3 Write unit tests for the fingerprint implementation
    - File: `tests/receipt-import/fingerprint.test.ts`
    - Assert no `crypto` imports in `fingerprint.ts`, a synchronous hex string return, and concrete case/whitespace examples
    - _Requirements: 8.1, 8.8_

- [x] 4. Implement quantity expansion
  - [x] 4.1 Create `src/lib/receipt-import/quantity.ts`
    - Implement `isValidQuantity`, `QUANTITY_CONFIRM_THRESHOLD` (50) and `expandProposalToInputs(proposal, status)` producing N inputs with identical product fields
    - Omit the location Fact when location is empty or whitespace-only
    - Carry the chosen Owner_Label and per-field provenance (`confirmed` for edited fields, otherwise unchanged)
    - _Requirements: 5.7, 6.4, 6.5, 7.1, 7.2, 7.3, 7.4, 7.5_

  - [x] 4.2 Write property test for unit expansion
    - **Property 16: Quantity N produces exactly N Item_Units sharing one Product with distinct identities**
    - File: `tests/receipt-import/expansion.property.test.ts`; file through the real store with `fake-indexeddb` once task 7.2 exists, otherwise check the expanded inputs
    - **Validates: Requirements 7.1, 7.2, 7.3**

  - [ ]* 4.3 Write property test for quantity validation
    - **Property 17: Invalid or oversized quantities are rejected before filing**
    - File: `tests/receipt-import/quantity-validation.property.test.ts`
    - **Validates: Requirements 7.4, 7.5**

  - [ ]* 4.4 Write property test for empty location
    - **Property 15: Empty location never becomes a stored Fact**
    - File: `tests/receipt-import/location.property.test.ts`
    - **Validates: Requirements 6.4**

- [x] 5. Implement the review projection and edits
  - [x] 5.1 Create `src/lib/receipt-import/proposal-view.ts`
    - Implement pure `describeProposal(proposal, source)` returning every field value, Provenance label, a text-bearing uncertainty marker for fields that are uncertain or `inferred`, empty-and-uncertain for missing fields, and the originating Source's text
    - Implement pure `applyProposalEdit(proposal, field, value)` that sets the new value with `confirmed` provenance and leaves other fields unchanged
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 5.2_

  - [ ]* 5.2 Write property test for uncertainty markers
    - **Property 8: Uncertainty markers track uncertainty and inferred provenance exactly**
    - File: `tests/receipt-import/uncertainty.property.test.ts`
    - **Validates: Requirements 4.3, 4.4, 4.5**

  - [ ]* 5.3 Write property test for the review projection
    - **Property 9: The review projection always surfaces every field, its provenance, and its source**
    - File: `tests/receipt-import/projection.property.test.ts`
    - **Validates: Requirements 4.1, 4.2**

  - [ ]* 5.4 Write property test for edit promotion
    - **Property 10: Editing a Proposal field always promotes it to confirmed**
    - File: `tests/receipt-import/edit.property.test.ts`
    - **Validates: Requirements 5.2**

- [x] 6. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 7. Implement the pipeline reducer and filing logic
  - [x] 7.1 Create `src/lib/receipt-import/pipeline.ts` (reducer only)
    - Define `ReceiptImportState`, `ReceiptImportEvent` and the pure `reduceReceiptImport`
    - Reject blank text and text over 20,000 characters without leaving `idle`
    - Branch to `duplicate-warning` when `fingerprint(text)` matches a stored `receipt` Source; handle `confirm-duplicate-import` (bypass check for this submission only) and `cancel-duplicate` (no side effects)
    - Handle `retry` (reuse the existing Source, never create a second one), `enter-by-hand`, `edit-field`, `decide` and `extraction-result`
    - Export the fixed Resting_Message and a mapper from any internal error to `ExtractionFailureReason` that never exposes error detail
    - _Requirements: 1.2, 1.3, 1.4, 2.4, 8.1, 8.2, 8.4, 8.5, 8.6, 9.1, 9.2, 9.4, 9.5, 9.6_

  - [x] 7.2 Create `src/lib/receipt-import/filing.ts`
    - Implement `fileProposal(store, proposal, decision, options)`: `reject` leaves the catalogue unchanged; `accept` files `owned`; `not-keeping` files `gone`
    - Block filing for an invalid Owner_Label, an invalid Quantity, or a Quantity over 50 without confirmation
    - File the first unit with `store.addItemFromExtraction`, then the remaining N-1 with `store.addSiblingUnit` using the returned `productId`, linked to the Proposal's Receipt_Source
    - Return the created call numbers; on a store rejection keep the Proposal available and report which call numbers were created
    - Implement `fileManualEntry(store, input, sourceId)` that validates product name and category, builds a Proposal with every field `confirmed`, and files it through `fileProposal`
    - Use only exported `CatalogueStore` operations
    - _Requirements: 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 6.1, 6.5, 7.1, 7.2, 7.4, 7.5, 10.2, 10.3, 10.4, 11.1, 11.2, 11.3, 11.5, 11.6_

  - [ ]* 7.3 Write property test for saving and rejecting input
    - **Property 1: Submitting receipt text always saves a Receipt_Source first, exactly once**
    - **Property 2: Blank or oversized submissions never start the pipeline**
    - File: `tests/receipt-import/submit.property.test.ts`; stub the Extraction_Service with generated outcomes
    - **Validates: Requirements 1.2, 1.3, 1.4, 2.1, 2.2, 2.3**

  - [x] 7.4 Write property test for failure paths
    - **Property 3: A saved Receipt_Source survives every failure path**
    - **Property 21: Retrying after failure never creates a second Receipt_Source**
    - File: `tests/receipt-import/failure.property.test.ts`
    - **Validates: Requirements 2.4, 9.1, 9.4**

  - [ ]* 7.5 Write property test for the failure message
    - **Property 22: The failure message never leaks internal error detail**
    - File: `tests/receipt-import/failure-message.property.test.ts`
    - **Validates: Requirements 9.2, 9.6**

  - [ ]* 7.6 Write property test for review decisions
    - **Property 11: Review decisions have exactly the filing effect the decision implies**
    - **Property 12: Filing preserves edited provenance and leaves unedited provenance alone**
    - File: `tests/receipt-import/decisions.property.test.ts`; use `fake-indexeddb`
    - **Validates: Requirements 5.3, 5.4, 5.5, 5.6, 5.7**

  - [ ]* 7.7 Write property test for source linkage and Owner_Label
    - **Property 13: Filed Item_Units always link back to their originating Receipt_Source**
    - **Property 14: Owner_Label is always present, defaulted, and well-formed on filing**
    - File: `tests/receipt-import/linkage.property.test.ts`; validate the resulting catalogue against `CatalogueSchema`
    - **Validates: Requirements 5.8, 6.1, 6.2, 6.5, 10.3, 11.2**

  - [x] 7.8 Write property test for duplicate handling
    - **Property 19: Cancelling a duplicate import is a true no-op**
    - **Property 20: "Import anyway" always proceeds as a normal, non-duplicate submission**
    - File: `tests/receipt-import/duplicate.property.test.ts`
    - **Validates: Requirements 8.4, 8.5, 8.6**

  - [ ]* 7.9 Write property test for manual entry
    - **Property 23: Manual entries are filed fully confirmed and through the same review rules**
    - **Property 24: Manual entry validates required fields before filing**
    - File: `tests/receipt-import/manual-entry.property.test.ts`
    - **Validates: Requirements 10.2, 10.4**

  - [ ]* 7.10 Write property test for store failures and confirmations
    - **Property 25: A rejected store write leaves the Proposal available and creates nothing partial**
    - **Property 26: Every successful filing names every call number it created, exactly once**
    - File: `tests/receipt-import/filing-outcome.property.test.ts`; simulate store rejection with a failing store double
    - **Validates: Requirements 11.5, 11.6**

- [x] 8. Implement the Extraction_Service
  - [x] 8.1 Create `src/lib/receipt-import/extraction.ts` (server-only)
    - Build the Gemini prompt with the receipt text in a fenced, labelled evidence block, never concatenated into the instruction string
    - Implement `validateExtractionOutput(raw)` over `proposalsFromExtractionResponse`-compatible schemas, and a Gemini call that makes at most one request per attempt
    - Read the API key from the server environment only
    - _Requirements: 3.1, 3.2, 3.9, 3.10, 9.7_

  - [x] 8.2 Create `src/app/api/extract/route.ts`
    - `POST` accepts `{ text }`, calls `extraction.ts`, and returns `{ lines }` or a fixed error code (`quota`, `timeout`, `upstream`) with 503/504
    - Enforce a 30-second `AbortController` timeout and never return raw upstream errors or stack traces
    - _Requirements: 3.1, 3.10, 9.2, 9.6, 9.7, 9.8_

  - [x] 8.3 Write unit tests for the Extraction_Service
    - File: `tests/receipt-import/extraction.test.ts`; mock the Gemini client
    - Cover a prompt-injection fixture parsed strictly as data, a single Gemini call per request, the 29s/31s cutoff with fake timers, error mapping without leaked detail, and a static import-graph check that the API key is never imported by client code
    - _Requirements: 3.9, 3.10, 9.6, 9.7, 9.8_

- [x] 9. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 10. Build the hook and UI
  - [x] 10.1 Implement `useReceiptImport()` in `src/lib/receipt-import/pipeline.ts`
    - Wrap `reduceReceiptImport` and perform the I/O: `store.saveReceiptSource` before any network call, `fetch("/api/extract")`, then `fileProposal` on accept/not-keeping
    - Map every fetch or validation failure to an `ExtractionFailureReason` and dispatch `extraction-result`
    - Expose created call numbers and store-error state
    - _Requirements: 2.1, 3.1, 5.3, 5.4, 9.1, 9.4, 11.1, 11.4, 11.5, 11.6_

  - [x] 10.2 Build the components
    - Add `src/components/ProposalCard.tsx` (fields, Provenance labels, text-plus-icon uncertainty markers, Source text panel, Owner_Label control defaulting to `personal`, optional location input, edit/accept/reject/not-keeping controls, quantity confirmation over 50) driven by `describeProposal`
    - Add `src/components/ManualEntryForm.tsx` (name, category, Quantity, Owner_Label, optional location, per-field validation messages)
    - Add `src/components/DuplicateWarning.tsx` (names the matching Source and its creation time; "Import anyway" and "Cancel")
    - Add `src/components/MailboxCard.tsx` (title "Connect your mailbox (coming soon)", plain-language copy, disabled connect control with visible text and `aria-disabled`, no network request, keyboard and screen reader reachable)
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.5, 5.1, 6.1, 6.2, 6.3, 7.4, 7.5, 8.2, 8.3, 10.1, 10.4, 12.1, 12.2, 12.3, 12.4, 12.5, 12.6_

  - [x] 10.3 Build the Add_Receipts_Screen in `src/app/add/page.tsx`
    - Paste text area with blank and 20,000-character messages, and the Google-use note about made-up receipts
    - Render stages: duplicate warning, extracting, proposal review list, "no products found" with Manual_Entry_Form offer, and failure state showing the Resting_Message with "Try again" and "Enter by hand"
    - Show a "could not be saved" message on store rejection and a confirmation naming new call numbers
    - Render the Mailbox_Card and a way back to the Drawer_View
    - _Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 3.11, 8.2, 8.3, 9.2, 9.3, 9.5, 11.5, 11.6, 12.1_

  - [x] 10.4 Add the 'Add receipts' button to the Drawer_View in `src/app/page.tsx`
    - Link to `/add`; newly filed units must appear without a page reload through the shared `useCatalogue()` state
    - _Requirements: 1.6, 11.4_

  - [ ]* 10.5 Write UI unit tests
    - Files: `tests/receipt-import/ui/*.test.tsx`
    - Cover paste input and notes, decision controls per Proposal, optional location input, Duplicate_Warning actions, failure-state actions and Resting_Message wording, Manual_Entry_Form fields and validation, new units visible in the Drawer_View, and Mailbox_Card copy, disabled state, no `fetch` on activation (spy) and accessibility queries
    - _Requirements: 1.1, 1.5, 1.6, 3.11, 5.1, 6.3, 8.3, 9.2, 9.3, 10.1, 11.4, 12.1, 12.2, 12.3, 12.4, 12.5, 12.6_

- [x] 11. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 12. Category picker with custom categories and unique prefixes
  - [x] 12.1 Add `resolveCategoryCode(catalogue, category)` to `src/lib/catalogue/ids.ts` and use it when filing
    - An existing category (compared ignoring case and whitespace) returns the prefix its Item_Units already use
    - A new category starts from `categoryCodeFromName(name)`; if a different category already uses that prefix, try the first letter plus later letters of the name, then step through `AAA`..`ZZZ` in order, and return the first unused prefix
    - Throw `CatalogueValidationError` when no prefix remains
    - Replace the `categoryCodeFromName(...)` argument to `nextCallNumber` in `addManualItem`, `addItemFromExtraction` and `addSiblingUnit` in `rules.ts` with `resolveCategoryCode(...)`
    - Existing call numbers and the Sample_Catalogue are unchanged; this is an additive behaviour change for new categories only
    - _Requirements: 13.9, 13.10, 13.11, 13.12, 13.13, 13.14_

  - [x] 12.2 Write property test for category prefix uniqueness
    - **Property 27: Two different categories never share a Call_Number prefix, and existing call numbers never change**
    - File: `tests/receipt-import/category-code.property.test.ts`; file Proposals with generated categories (including names with the same first three letters, accents, and names with no letters) in sequence and assert prefixes stay unique per category, repeated filing of one category keeps its prefix, and earlier call numbers are unchanged
    - **Validates: Requirements 13.9, 13.11, 13.12, 13.14**

  - [x] 12.3 Create `src/lib/receipt-import/category-options.ts`
    - Pure `categoryOptions(catalogue, query)` returns the filtered, alphabetically sorted list (existing categories plus starter set, de-duplicated ignoring case) and an optional `create` option when nothing matches
    - Return the prefix that the chosen or created category would receive, using `resolveCategoryCode`
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.8_

  - [ ]* 12.4 Write property test for category options
    - **Property 28: Category options are de-duplicated ignoring case, and a create option appears exactly when nothing matches**
    - File: `tests/receipt-import/category-options.property.test.ts`
    - **Validates: Requirements 13.1, 13.2, 13.3, 13.4**

  - [x] 12.5 Build `src/components/CategoryPicker.tsx` and use it in `ProposalCard` and `ManualEntryForm`
    - Combobox with keyboard support and ARIA roles, the `Create "<text>"` option, the prefix preview, and the existing empty-category validation message
    - Selecting or creating sets the category Provenance to `confirmed` through `applyProposalEdit`
    - _Requirements: 13.1, 13.2, 13.3, 13.5, 13.6, 13.7, 13.8_

  - [ ]* 12.6 Write UI unit tests for the Category_Picker
    - File: `tests/receipt-import/ui/category-picker.test.tsx`
    - Cover filtering, the create flow, case-insensitive match, keyboard operation, ARIA roles and the empty-category message
    - _Requirements: 13.2, 13.3, 13.4, 13.5, 13.6_

- [x] 13. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate universal correctness properties from design.md and run at least 100 iterations each
- Unit tests validate specific examples, fixtures, UI behavior and error paths
- Tasks 1.1, 1.2 and 12.1 are the only changes to catalogue-core. Tasks 1.1 and 1.2 are additive. Task 12.1 changes only how the prefix is chosen for a category that has no items yet
- Run tests with `npm test` (`vitest --run`), not in watch mode

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "2.1", "3.1"] },
    { "id": 2, "tasks": ["1.3", "2.2", "3.2", "3.3", "4.1", "5.1"] },
    { "id": 3, "tasks": ["2.3", "2.4", "2.5", "2.6", "4.2", "4.3", "4.4", "5.2", "5.3", "5.4"] },
    { "id": 4, "tasks": ["6"] },
    { "id": 5, "tasks": ["7.1", "7.2", "8.1"] },
    { "id": 6, "tasks": ["7.3", "7.4", "7.5", "7.6", "7.7", "7.8", "7.9", "7.10", "8.2"] },
    { "id": 7, "tasks": ["8.3"] },
    { "id": 8, "tasks": ["9"] },
    { "id": 9, "tasks": ["10.1", "10.2"] },
    { "id": 10, "tasks": ["10.3", "10.4"] },
    { "id": 11, "tasks": ["10.5"] },
    { "id": 12, "tasks": ["11"] },
    { "id": 13, "tasks": ["12.1"] },
    { "id": 14, "tasks": ["12.2", "12.3"] },
    { "id": 15, "tasks": ["12.4", "12.5"] },
    { "id": 16, "tasks": ["12.6"] },
    { "id": 17, "tasks": ["13"] }
  ]
}
```
