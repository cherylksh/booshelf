# Implementation Plan: librarian-decision

## Overview

Implementation is bottom-up in TypeScript and makes no changes to `catalogue-core` or `receipt-import`. Pure, React-free logic in `src/lib/librarian-decision/` comes first (Context_Package and Recommendation schemas, candidate set, citation and Care_Link enforcement, Proposed_Update filtering, Consulted_Panel projection). Next come the server-only Decision_Service modules (`librarian.ts`, `advisor.ts`, `decision-service.ts`) and the `/api/ask` route, then the pure conversation reducer and `useLibrarianConversation()` hook, and finally the Ask_Screen UI and the Drawer_View button. Each property-based test (Vitest + fast-check, `tests/librarian-decision/*.property.test.ts`) sits next to the code it checks. Tests run with `vitest --run`. The Gemini API is never called in tests.

## Tasks

- [x] 1. Define schemas, candidate set, enforcement and test generators
  - [x] 1.1 Create `src/lib/librarian-decision/context-package.ts`
    - Define zod schemas and types for `MatchKind`, `LookupStatus`, `MatchedFact`, `MatchedItem`, `CareOption`, `Unknown` and `ContextPackage`
    - Implement pure `validateContextPackage(raw)` returning the package or `{ failure: "schema-mismatch" }`, and `classifyLookupStatus(matchedItems)`
    - Reuse `ProvenanceSchema` from `src/lib/catalogue/types.ts`; do not redefine catalogue types
    - _Requirements: 3.1, 3.2, 3.8, 4.1, 4.2_

  - [x] 1.2 Create `src/lib/librarian-decision/candidates.ts`
    - Define the `CandidateFact` wire type (`itemId`, `callNumber`, `status`, `careLinks`, `facts` with provenance and sourceId) and `MAX_CANDIDATES = 200`
    - Implement `buildCandidateSet(cat, need)` on top of `getCandidateItems` and `filterItems`, `rankByRelevance`, and `buildCandidateFacts(cat, candidates)` that iterates only over the given Candidate_Set
    - _Requirements: 2.1, 2.2, 2.3, 2.5, 2.6, 2.7_

  - [x] 1.3 Create `src/lib/librarian-decision/recommendation.ts`
    - Define `Outcome`, `ProposedUpdate`, `Recommendation` schemas with the outcome-shape refinements, and `parseRecommendation(raw)`
    - Implement `CitationSource`, `sourceFromCandidateFacts`, `sourceFromCatalogue`, `enforceCitations` (returns `{ failure: "no-valid-citation" }` when nothing valid remains) and `enforceCareOptions`
    - _Requirements: 3.6, 5.1, 5.3, 5.4, 5.5, 5.7, 6.1, 6.2, 6.3, 6.4, 6.7, 6.8, 6.9, 8.1, 8.3, 8.4, 8.6, 9.3, 10.1_

  - [x] 1.4 Create generators in `tests/librarian-decision/arbitraries.ts`
    - Implement `arbNeed`, `arbWhitespaceOnlyText`, `arbOversizedNeed`, `arbMatchedItem`, `arbContextPackage`, `arbRecommendation` (all four outcomes, with and without citations, questions and updates), `arbProposedUpdate`, `arbDecisionFailureReason`, `arbConversationEvent`
    - Reuse `arbCatalogue`, `arbItemUnit` and `arbEditableField` from `tests/catalogue/arbitraries.ts`
    - _Requirements: 1.3, 1.4, 2.3, 5.1, 10.1_

  - [ ]* 1.5 Write property tests for the candidate set
    - **Property 3: Candidate_Set construction respects the 200-item rule and never includes a `gone` item**
    - **Property 4: The request never carries an item outside the Candidate_Set**
    - Files: `tests/librarian-decision/candidate-set.property.test.ts`, `tests/librarian-decision/candidate-payload.property.test.ts`
    - **Validates: Requirements 2.2, 2.3, 2.5, 2.6**

  - [ ]* 1.6 Write property tests for schemas and outcome shape
    - **Property 6: Context_Package and Recommendation are accepted if and only if they match their schema**
    - **Property 8: Every accepted Recommendation satisfies its outcome's shape contract**
    - **Property 16: A Proposed_Update always names an Item_ID, a Fact, and both values**
    - Files: `tests/librarian-decision/schema.property.test.ts`, `tests/librarian-decision/outcome-shape.property.test.ts`, `tests/librarian-decision/proposed-update-shape.property.test.ts`
    - **Validates: Requirements 3.8, 5.1, 5.3, 5.4, 5.5, 5.7, 9.3, 10.1**

  - [ ]* 1.7 Write property tests for citation enforcement
    - **Property 10: A Cited_Item is valid only if it is real, matched, non-`gone`, and status-consistent**
    - **Property 11: Dropping invalid citations is idempotent and fails closed when nothing valid remains**
    - Files: `tests/librarian-decision/citation-validity.property.test.ts`, `tests/librarian-decision/citation-enforcement.property.test.ts`; quantify over both `sourceFromCandidateFacts` and `sourceFromCatalogue`
    - **Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.7, 6.8, 6.9**

  - [ ]* 1.8 Write property test for Care_Option validity
    - **Property 12: Every displayed Care_Option traces to a stored Care_Link of a cited item, and an empty set is still valid**
    - File: `tests/librarian-decision/care-option-validity.property.test.ts`
    - **Validates: Requirements 3.6, 8.1, 8.3, 8.4, 8.6**

  - [ ]* 1.9 Write property test for Matched_Item membership
    - **Property 5: Every Matched_Item belongs to the Candidate_Set it was built from**
    - File: `tests/librarian-decision/matched-item-membership.property.test.ts`; use a stub Librarian that returns generated schema-valid packages
    - **Validates: Requirements 3.3**

- [x] 2. Implement Proposed_Update filtering, the Consulted_Panel projection and Outcome badge text
  - [x] 2.1 Create `src/lib/librarian-decision/proposed-update.ts`
    - Implement `isDisplayableProposedUpdate(cat, update)` that requires an existing Item_ID and a field in `EDITABLE_FIELDS`
    - _Requirements: 10.6_

  - [x] 2.2 Create `src/lib/librarian-decision/consulted-view.ts`
    - Implement pure `describeConsultedPanel(cat, context, recommendation)` returning one entry per Matched_Item with Call_Number, product name, Status, Match_Kind, reason and a `cited` flag
    - _Requirements: 7.2, 7.3_

  - [x] 2.3 Create `src/components/OutcomeBadge.tsx`
    - Export `OUTCOME_BADGE_TEXT` ("Use what you have", "Care or repair", "Buy", "Check first") and a badge component that shows the text label
    - _Requirements: 5.8, 5.9_

  - [ ]* 2.4 Write property test for Proposed_Update filtering
    - **Property 19: A Proposed_Update naming an unknown item or a non-editable field is never displayed**
    - File: `tests/librarian-decision/proposed-update-filter.property.test.ts`
    - **Validates: Requirements 10.6**

  - [ ]* 2.5 Write property test for the Consulted_Panel projection
    - **Property 13: The Consulted_Panel projection always surfaces every Matched_Item's fields and citation status**
    - File: `tests/librarian-decision/consulted-panel.property.test.ts`
    - **Validates: Requirements 7.2, 7.3**

  - [ ]* 2.6 Write property test for the Outcome badge mapping
    - **Property 9: The Outcome badge text mapping is total and fixed**
    - File: `tests/librarian-decision/outcome-badge.property.test.ts`
    - **Validates: Requirements 5.9**

- [x] 3. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 4. Implement the Decision_Service and API route
  - [x] 4.1 Create `src/lib/librarian-decision/decision-service.ts`
    - Define `DecisionFailureReason`, `DECISION_TIMEOUT_MS` (30,000), `RESTING_MESSAGE`, `failureMessage` (always the fixed text) and `classifyOutcome`
    - _Requirements: 4.3, 4.4, 4.7, 11.2, 11.4_

  - [x] 4.2 Create `src/lib/librarian-decision/librarian.ts` (server-only)
    - Implement pure `buildLibrarianRequest(need, candidateFacts)` with the Need and Facts in a fenced, labelled evidence block, and `runLibrarian` that makes at most one Gemini call under a 30-second `AbortController` and validates with `validateContextPackage`
    - Import nothing from `src/lib/catalogue/store.ts`; read the API key from the server environment only
    - _Requirements: 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 9.6, 11.1, 11.4, 11.5, 11.6_

  - [x] 4.3 Create `src/lib/librarian-decision/advisor.ts` (server-only)
    - Implement pure `buildAdvisorRequest(need, contextPackage, reply?)` using the same evidence-block pattern, and `runAdvisor(need, contextPackage, candidateFacts, reply?)` that makes at most one Gemini call, validates with `parseRecommendation`, then applies `enforceCitations` and `enforceCareOptions` against `sourceFromCandidateFacts(candidateFacts)`
    - Drop Proposed_Updates that fail `isDisplayableProposedUpdate` only in the browser; the server has no Catalogue
    - _Requirements: 5.1, 5.2, 5.3, 5.6, 6.5, 6.6, 8.5, 9.1, 9.2, 9.3, 9.4, 9.6, 10.1, 11.1, 11.4, 11.5_

  - [x] 4.4 Create `src/app/api/ask/route.ts`
    - `POST` accepts `{ need, candidateFacts, priorContext?, reply? }`; a new Need runs `runLibrarian` then `runAdvisor`; a reply with `priorContext` validates it and runs only `runAdvisor`; a reply without `priorContext` returns `invalid_request` with no Gemini call
    - Return `{ recommendation, context }` or `{ error }` with the same codes and 503/504 mapping as `src/app/api/extract/route.ts`; never return raw upstream errors; store nothing on the server
    - _Requirements: 1.2, 9.5, 9.6, 11.2, 11.3, 11.4, 11.6, 11.8_

  - [ ]* 4.5 Write property tests for Lookup_Status, clarifying questions and failure messages
    - **Property 7: Lookup_Status classification is exact, and a failed lookup never yields a Recommendation**
    - **Property 14: A Clarifying_Question appears if and only if the Context_Package carries a qualifying Unknown**
    - **Property 20: The failure message never leaks internal error detail**
    - Files: `tests/librarian-decision/lookup-status.property.test.ts`, `tests/librarian-decision/clarifying-question.property.test.ts`, `tests/librarian-decision/failure-message.property.test.ts`
    - **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.7, 9.4, 11.2**

  - [ ]* 4.6 Write unit tests for the Decision_Service
    - File: `tests/librarian-decision/decision-service.test.ts`; mock the Gemini client
    - Cover a prompt-injection fixture parsed strictly as data, one Gemini call per step, a reply making exactly one call, a reply without `priorContext` returning `invalid_request` with zero calls, the 29s/31s cutoff with fake timers for each step, and static import-graph checks that the API key is not imported by client code and that server modules do not import the Catalogue store or IndexedDB code
    - _Requirements: 9.5, 9.6, 11.4, 11.5, 11.6, 11.8_

- [x] 5. Checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

- [x] 6. Implement the conversation reducer and hook
  - [x] 6.1 Create `src/lib/librarian-decision/conversation.ts` (reducer)
    - Define `ConversationState`, `ConversationTurn`, `ConversationEvent` and pure `reduceConversation`
    - Reject blank text and text over 1,000 characters without adding a turn; only append to `turns`; keep `activeNeed` (candidateFacts and context) unchanged on `reply`; handle `decision-result`, `confirm-update`, `dismiss-update` and `retry`
    - _Requirements: 1.3, 1.4, 1.6, 4.4, 4.5, 9.5, 10.3, 10.5, 10.7_

  - [x] 6.2 Implement `useLibrarianConversation()` in `src/lib/librarian-decision/conversation.ts`
    - On `ask`, read the live Catalogue, call `buildCandidateSet` and `buildCandidateFacts`, then `fetch("/api/ask")`; on `reply`, resend the stored `candidateFacts` and context without rebuilding the Candidate_Set
    - Re-check every Recommendation with `enforceCitations` and `enforceCareOptions` against `sourceFromCatalogue` of the current Catalogue, turn `no-valid-citation` into a Decision_Failure, and filter Proposed_Updates with `isDisplayableProposedUpdate`
    - Call `store.confirmEdit` only on a user `confirm-update`; keep the Proposed_Update available and show an "update could not be saved" message on store rejection
    - _Requirements: 1.2, 2.1, 2.4, 6.7, 6.8, 9.5, 10.4, 10.6, 10.8, 11.2, 11.3_

  - [ ]* 6.3 Write property tests for input validation and conversation order
    - **Property 1: Blank, whitespace-only, and oversized Needs never reach the Decision_Service**
    - **Property 2: The Conversation only ever grows, in the order turns occurred**
    - Files: `tests/librarian-decision/need-validation.property.test.ts`, `tests/librarian-decision/conversation-order.property.test.ts`
    - **Validates: Requirements 1.3, 1.4, 1.6, 9.5**

  - [ ]* 6.4 Write property test for call counts and reply reuse
    - **Property 15: A new Need runs each step at most once, and a reply runs only the Advisor on the stored Context_Package**
    - File: `tests/librarian-decision/call-count.property.test.ts`; use call-counting stub Librarian and Advisor and a spy on `buildCandidateSet`
    - **Validates: Requirements 9.5, 9.6**

  - [ ]* 6.5 Write property tests for catalogue safety and live re-check
    - **Property 17: The Catalogue never changes without an explicit confirmation**
    - **Property 18: Confirming a Proposed_Update writes exactly that change, as confirmed, through the one edit path**
    - **Property 21: Citations are re-checked against the live Catalogue before display**
    - Files: `tests/librarian-decision/no-mutation-without-confirmation.property.test.ts`, `tests/librarian-decision/confirm-update.property.test.ts`, `tests/librarian-decision/live-citation-recheck.property.test.ts`; use `fake-indexeddb` with the real `CatalogueStore` for Property 18
    - **Validates: Requirements 6.1, 6.3, 6.4, 6.7, 6.8, 8.3, 10.3, 10.4, 10.5, 10.7, 11.3**

- [x] 7. Build the Ask_Screen UI
  - [x] 7.1 Build `src/components/ConsultedPanel.tsx` and `src/components/ProposedUpdateCard.tsx`
    - `ConsultedPanel`: heading "Catalogue consulted", entries from `describeConsultedPanel` with text "cited" markers, links to the Detail_View, "no suitable item was found" copy, keyboard and screen reader reachable
    - `ProposedUpdateCard`: current and proposed values with "Confirm" and "Dismiss" actions
    - Reuse `IndexCard` and `CallNumber` styling
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 10.2_

  - [x] 7.2 Build the Ask_Screen in `src/app/ask/page.tsx`
    - Need text input with blank and 1,000-character messages, the Conversation in order, `OutcomeBadge`, explanation, Care_Links as labelled clickable URLs, "General advice" label, the placeholder for items with no Care_Link, one Clarifying_Question with a reply input, `ProposedUpdateCard`, `ConsultedPanel`
    - Show the Resting_Message with "Try again" on Decision_Failure and never present it as `buy`; state that the person makes the final decision; show the Google-data-use and made-up-content note; provide a way back to the Drawer_View
    - _Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 4.4, 4.5, 4.7, 5.8, 5.9, 5.10, 8.2, 8.4, 8.6, 9.5, 11.2, 11.7_

  - [x] 7.3 Add the 'Ask the librarian' button to the Drawer_View in `src/app/page.tsx`
    - Link to `/ask`
    - _Requirements: 1.5_

  - [ ]* 7.4 Write UI unit tests
    - Files: `tests/librarian-decision/ui/*.test.tsx`
    - Cover input and limit messages, navigation to and from the Ask_Screen, Outcome badge per Outcome, `buy` prominence, the final-decision statement, Care_Link and "General advice" rendering, "Try again", Proposed_Update Confirm/Dismiss, Consulted_Panel content, keyboard access and navigation to the Detail_View, and the data-use note
    - _Requirements: 1.1, 1.4, 1.5, 4.5, 5.8, 5.10, 7.1, 7.4, 7.5, 7.6, 8.2, 8.4, 10.2, 11.7_

  - [x] 7.5 Check `data/sample-catalogue` supports the six scenarios in Requirement 12
    - Check that `items.json`, `products.json` and `sources.json` hold: an `owned` Item_Unit for a common need, a `lent-out` Item_Unit, a `broken` Item_Unit whose Product has a Care_Link, an Item_Unit the user could give away, and a Need that matches no Item_Unit (the sixth scenario, a Need naming no item or situation, needs no catalogue data)
    - Add or adjust made-up items only where one is missing, keeping Item_IDs, Source_IDs and Provenance consistent with the `catalogue-core` types
    - List in `data/sample-catalogue/README.md` which Item_Unit serves each scenario
    - _Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6_

- [x] 8. Final checkpoint - Ensure all tests pass
  - Ensure all tests pass, ask the user if questions arise.

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP
- Each task references specific requirements for traceability
- Checkpoints ensure incremental validation
- Property tests validate the 21 correctness properties from design.md and run at least 100 iterations each
- Unit tests cover fixtures, UI behavior and error paths. Wording-dependent AI behavior (Requirements 12.1 to 12.6 and explanation quality) is checked by hand against the six scripted scenarios on the Sample_Catalogue, not by automated tests
- No task changes `catalogue-core` or `receipt-import`
- Run tests with `npm test` (`vitest --run`), not in watch mode

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "7.5"] },
    { "id": 1, "tasks": ["1.2"] },
    { "id": 2, "tasks": ["1.3"] },
    { "id": 3, "tasks": ["1.4", "2.1", "2.2", "2.3"] },
    { "id": 4, "tasks": ["1.5", "1.6", "1.7", "1.8", "1.9", "2.4", "2.5", "2.6"] },
    { "id": 5, "tasks": ["3"] },
    { "id": 6, "tasks": ["4.1", "4.2"] },
    { "id": 7, "tasks": ["4.3"] },
    { "id": 8, "tasks": ["4.4", "4.5"] },
    { "id": 9, "tasks": ["4.6"] },
    { "id": 10, "tasks": ["5"] },
    { "id": 11, "tasks": ["6.1"] },
    { "id": 12, "tasks": ["6.2", "6.3"] },
    { "id": 13, "tasks": ["6.4", "6.5", "7.1"] },
    { "id": 14, "tasks": ["7.2", "7.3"] },
    { "id": 15, "tasks": ["7.4"] },
    { "id": 16, "tasks": ["8"] }
  ]
}
```
