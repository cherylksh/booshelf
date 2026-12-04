# Requirements Document

## Introduction

The librarian-decision feature lets a person describe a need or a problem in plain language and receive an ownership-informed recommendation. The Librarian searches the Catalogue and builds a Context_Package. The Advisor reads the Context_Package and returns exactly one Outcome: `use-existing`, `care-repair`, `buy`, or `check-first`. The answer shows a "Catalogue consulted" panel listing the cards used and why. When missing information could change the answer, the Advisor asks one specific clarifying question. When the conversation reveals a new fact, the fact is saved only after the person confirms it.

This spec covers Must items only. Bounded care link lookup for newly added items, ZIP import, and the MCP connector are out of scope. Care guidance comes from the Care_Links already stored in the Catalogue. The person always makes the final decision, and the app never buys, books, or repairs anything.

This spec reuses the data types and rules of `catalogue-core` (`.kiro/specs/catalogue-core`) and the conventions of `receipt-import` (`.kiro/specs/receipt-import`) and does not redefine them: Catalogue, Item_Unit, Product, Source, Fact, Provenance, Status, Owner_Label, Item_ID, Call_Number, Care_Link, Catalogue_Store, Detail_View and Edit_Modal keep the meanings given there. The exclusion of `gone` Item_Units from candidate lists (Requirement 5.3 of `catalogue-core`) and the confirmation-gated edit rules (Requirements 4.2 to 4.6 of `catalogue-core`) remain owned by `catalogue-core`. The Resting_Message, Extraction_Failure handling pattern, server-only API key rule, and 30-second timeout follow `receipt-import` and are applied here to the Librarian and Advisor calls.

PRD references carried through: US-4, US-5, H6, A4, A5, A6, A7, A8, M5. Supporting PRD sections: 3.4 (safeguards), 4 (roles), 9.3 (retrieval), 9.4 (context package), 9.5 (Gemini free tier), 9.7 (safety and reliability), 9.8 (development approach).

---

## Glossary

- **Ask_Screen**: the screen where the person types a need or problem and reads the answer.
- **Need**: the plain-language text the person submits describing what they want or what has gone wrong.
- **Librarian**: the AI step that selects relevant Item_Units for a Need and builds the Context_Package. The Librarian runs on the server through Gemini Flash-Lite.
- **Advisor**: the AI step that reads the Context_Package, the Need, and any replies to Clarifying_Questions, and returns a Recommendation. The Advisor is separate from the Librarian and uses the same Gemini model.
- **Decision_Service**: the server-side component that calls Gemini for the Librarian and the Advisor and returns structured JSON.
- **Candidate_Set**: the Item_Units returned by text and field search over the Catalogue for a Need, before the Librarian judges relevance. The Candidate_Set contains no Item_Unit with Status `gone`.
- **Context_Package**: the structured record the Librarian hands to the Advisor. The Context_Package built for a submitted Need is reused for each reply to a Clarifying_Question about that Need. The Context_Package holds Matched_Items, Care_Options, Unknowns, Suggested_Questions, and one Lookup_Status.
- **Matched_Item**: an entry in the Context_Package that names one Item_ID, a Match_Kind, a plain-language reason for the match, and the decision-relevant Facts of that Item_Unit, each with its Provenance and Source_ID.
- **Match_Kind**: `exact` when the Item_Unit is the kind of thing the Need names, or `alternative` when the Item_Unit can serve the Need by function.
- **Care_Option**: a Care_Link stored on the Product of a Matched_Item, together with the Item_ID of that Matched_Item.
- **Unknown**: a piece of information absent from the Catalogue or in conflict between Facts, where the information could change the Recommendation.
- **Suggested_Question**: a question the Librarian proposes to resolve an Unknown.
- **Lookup_Status**: one of `matches-found`, `no-suitable-match`, or `lookup-failed`.
- **Recommendation**: the Advisor's structured answer. A Recommendation holds one Outcome, a plain-language explanation, the Cited_Items, and optionally one Clarifying_Question.
- **Outcome**: one of `use-existing`, `care-repair`, `buy`, or `check-first`.
- **Outcome_Badge**: the labelled text badge on the Ask_Screen that shows the Outcome of a Recommendation.
- **Sample_Catalogue**: the made-up demonstration Catalogue stored in `data/sample-catalogue` (`items.json`, `products.json`, `sources.json`).
- **Cited_Item**: an Item_ID that a Recommendation names as evidence.
- **Clarifying_Question**: one specific question the Advisor asks the person when a missing piece of information could change the Outcome.
- **Consulted_Panel**: the "Catalogue consulted" panel on the Ask_Screen listing each Cited_Item and Matched_Item with its reason.
- **Conversation**: the ordered Needs, Recommendations, Clarifying_Questions and person's replies shown on the Ask_Screen during one session.
- **Proposed_Update**: a change to a Fact of an Item_Unit that the Advisor suggests because the Conversation revealed new information. A Proposed_Update is unsaved until the person confirms it.
- **Decision_Failure**: any outcome where the Decision_Service returns an error, times out, reaches a free-tier quota limit, or returns output that does not match the Context_Package or Recommendation schema.
- **Resting_Message**: the friendly message "The librarian is resting, try again later", as defined by `receipt-import`.

---

## Requirements

---

### Requirement 1: Ask in natural language (PRD US-4, H6)

**User Story:** As a user, I want to describe a need or a problem in my own words, so that I can ask the librarian without learning a query syntax.

#### Acceptance Criteria

1. THE Ask_Screen SHALL provide a text input that accepts a Need.
2. WHEN the user submits a non-empty Need, THE Decision_Service SHALL run the Librarian and then the Advisor for that Need.
3. IF the user submits a Need that is empty or contains only whitespace, THEN THE Ask_Screen SHALL display a message asking the user to describe a need and SHALL NOT call the Decision_Service.
4. IF the user submits a Need longer than 1,000 characters, THEN THE Ask_Screen SHALL display a message stating the 1,000-character limit and SHALL NOT call the Decision_Service.
5. THE Drawer_View SHALL show an 'Ask the librarian' button that opens the Ask_Screen, and THE Ask_Screen SHALL have a way back to the Drawer_View.
6. THE Ask_Screen SHALL display the Conversation in the order in which the Needs, Recommendations, Clarifying_Questions and replies occurred.

---

### Requirement 2: Retrieval over the current Catalogue (PRD US-4, A4, A5, 9.3)

**User Story:** As a user, I want the librarian to search what I actually own right now, so that the answer reflects my latest edits.

#### Acceptance Criteria

1. WHEN a Need is submitted, THE Librarian SHALL build the Candidate_Set from the Catalogue as the Catalogue_Store holds the Catalogue at that moment.
2. THE Candidate_Set SHALL contain only Item_Units that the Catalogue_Store returns as candidates under Requirement 5.3 of `catalogue-core`, so that no Item_Unit with Status `gone` is in the Candidate_Set.
3. WHEN the Catalogue holds 200 or fewer Item_Units that do not have Status `gone`, THE Librarian SHALL make the Candidate_Set all of those Item_Units and SHALL use text and field search over product name, category and indexed keywords only to order them.
4. WHEN the user confirms an edit in the Edit_Modal, THE Librarian SHALL use the updated value in the next Candidate_Set built in the same session.
5. WHEN the Catalogue holds more than 200 Item_Units that do not have Status `gone`, THE Librarian SHALL make the Candidate_Set the 200 Item_Units ranked highest by text and field search over product name, category and indexed keywords.
6. THE Decision_Service SHALL send to Gemini only the Need and the Facts of Item_Units in the Candidate_Set, and THE Decision_Service SHALL NOT send Item_Units outside the Candidate_Set.
7. THE Decision_Service SHALL NOT use a vector database to build the Candidate_Set.

---

### Requirement 3: Context package (PRD A4, A5, 9.4)

**User Story:** As a user, I want the advisor to receive a structured summary of the relevant items, so that the recommendation rests on evidence from my catalogue.

#### Acceptance Criteria

1. WHEN the Librarian completes, THE Librarian SHALL produce a Context_Package containing Matched_Items, Care_Options, Unknowns, Suggested_Questions, and one Lookup_Status.
2. THE Librarian SHALL include in each Matched_Item the Item_ID, the Match_Kind, a plain-language reason, and the decision-relevant Facts with the Provenance and Source_ID of each Fact.
3. THE Librarian SHALL include in the Context_Package only Matched_Items whose Item_ID is in the Candidate_Set.
4. THE Librarian SHALL mark each Matched_Item as `exact` when the Item_Unit is the kind of thing the Need names, and as `alternative` when the Item_Unit can serve the Need by function.
5. WHERE a Matched_Item has Status `lent-out` or `broken`, THE Librarian SHALL include that Status in the Matched_Item Facts so that the Advisor can state it.
6. THE Librarian SHALL include in the Care_Options each Care_Link stored on the Product of a Matched_Item and SHALL NOT include a Care_Link that is not stored in the Catalogue.
7. WHEN a Fact that could change the Outcome is absent from the Catalogue or two Facts conflict, THE Librarian SHALL add an Unknown and a Suggested_Question for that Fact.
8. THE Decision_Service SHALL validate the Context_Package against the Context_Package schema before the Advisor reads the Context_Package.

---

### Requirement 4: Lookup status distinguishes no match from failure (PRD A8)

**User Story:** As a user, I want to know whether the librarian found nothing suitable or simply could not look, so that I do not buy something because of a technical fault.

#### Acceptance Criteria

1. WHEN the Librarian completes with at least one Matched_Item, THE Librarian SHALL set the Lookup_Status to `matches-found`.
2. WHEN the Librarian completes with no Matched_Item, THE Librarian SHALL set the Lookup_Status to `no-suitable-match`.
3. IF a Decision_Failure occurs while the Librarian runs, THEN THE Decision_Service SHALL set the Lookup_Status to `lookup-failed`.
4. IF the Lookup_Status is `lookup-failed`, THEN THE Ask_Screen SHALL display the Resting_Message and SHALL NOT display a Recommendation.
5. IF the Lookup_Status is `lookup-failed`, THEN THE Ask_Screen SHALL offer a "Try again" action that resubmits the same Need.
6. WHILE the Lookup_Status is `no-suitable-match`, THE Advisor SHALL state in the explanation that the Catalogue holds no suitable item for the Need.
7. THE Ask_Screen SHALL NOT present a `lookup-failed` result as an Outcome of `buy`.

---

### Requirement 5: Advisor returns one of four outcomes (PRD US-4, A6)

**User Story:** As a user, I want a clear recommendation that tells me to use what I have, care for it, buy, or check something first, so that I can decide quickly.

#### Acceptance Criteria

1. WHEN the Context_Package passes validation, THE Advisor SHALL return a Recommendation containing exactly one Outcome from `use-existing`, `care-repair`, `buy`, or `check-first`.
2. THE Advisor SHALL address the Need and the constraints stated in the Need in the explanation of the Recommendation.
3. THE Decision_Service SHALL validate the Recommendation against the Recommendation schema before the Ask_Screen displays the Recommendation.
4. WHEN the Outcome is `use-existing`, THE Recommendation SHALL name at least one Cited_Item.
5. WHEN the Outcome is `care-repair`, THE Recommendation SHALL name at least one Cited_Item.
6. WHEN the Outcome is `buy`, THE Advisor SHALL state in the explanation why the Matched_Items, if any, do not fit the Need.
7. WHEN the Outcome is `check-first`, THE Recommendation SHALL contain one Clarifying_Question.
8. THE Ask_Screen SHALL accept `buy` as a valid Outcome and SHALL display the `buy` Recommendation with the same prominence as the other Outcomes.
9. THE Ask_Screen SHALL display each Outcome as a labelled Outcome_Badge with the text "Use what you have" for `use-existing`, "Care or repair" for `care-repair`, "Buy" for `buy`, and "Check first" for `check-first`.
10. THE Ask_Screen SHALL state that the person makes the final decision, and THE Decision_Service SHALL NOT purchase, book, or repair anything.

---

### Requirement 6: Cited items exist and respect status (PRD US-4, A5, A6, 9.8)

**User Story:** As a user, I want every item the librarian cites to be a real card that is actually available, so that I never act on an invented or discarded item.

#### Acceptance Criteria

1. THE Decision_Service SHALL ensure that every Cited_Item of a Recommendation has an Item_ID that exists in the Catalogue.
2. THE Decision_Service SHALL ensure that every Cited_Item of a Recommendation is a Matched_Item of the Context_Package from which the Recommendation was produced.
3. THE Decision_Service SHALL ensure that no Cited_Item has Status `gone`.
4. WHEN the Outcome is `use-existing`, THE Decision_Service SHALL ensure that every Cited_Item has Status `owned`, `lent-out`, or `broken`, and that at least one Cited_Item has Status `owned` or `lent-out`.
5. WHERE a Cited_Item has Status `lent-out`, THE Advisor SHALL state in the explanation that the Item_Unit is lent out and SHALL suggest asking for the Item_Unit back or choosing an alternative.
6. WHERE a Cited_Item has Status `broken`, THE Advisor SHALL state in the explanation that the Item_Unit is broken.
7. IF a Cited_Item breaks any rule of acceptance criteria 1 to 4 of this Requirement, THEN THE Decision_Service SHALL drop that citation from the Recommendation.
8. IF a Recommendation with the Outcome `use-existing` or `care-repair` has no valid Cited_Item left after citations are dropped, or a `use-existing` Recommendation has no Cited_Item with Status `owned` or `lent-out` left, THEN THE Decision_Service SHALL treat the result as a Decision_Failure and THE Ask_Screen SHALL display the Resting_Message.
9. WHEN a citation is dropped and the Recommendation is still valid, THE Ask_Screen SHALL display the Recommendation without the dropped citation and without the Resting_Message.

---

### Requirement 7: Catalogue consulted panel (PRD US-4, 5)

**User Story:** As a user, I want to see which cards the librarian looked at and why, so that I can judge whether to trust the answer.

#### Acceptance Criteria

1. WHEN a Recommendation is displayed, THE Ask_Screen SHALL display the Consulted_Panel with the heading "Catalogue consulted".
2. THE Consulted_Panel SHALL list each Matched_Item with its Call_Number, product name, Status, Match_Kind, and the reason from the Matched_Item.
3. THE Consulted_Panel SHALL mark each Cited_Item as cited by text.
4. WHEN the user selects an entry in the Consulted_Panel, THE Ask_Screen SHALL navigate to the Detail_View of that Item_Unit.
5. WHILE the Lookup_Status is `no-suitable-match`, THE Consulted_Panel SHALL state that no suitable item was found.
6. THE Consulted_Panel SHALL be reachable and readable by keyboard and screen reader.

---

### Requirement 8: Care and repair guidance (PRD US-5)

**User Story:** As a user, I want care or repair advice for what I already own before I think about replacing it, so that I can look after my things.

#### Acceptance Criteria

1. WHEN the Outcome is `care-repair`, THE Recommendation SHALL include at least one Care_Option that belongs to a Cited_Item, or SHALL state that the guidance is general.
2. WHEN a Recommendation includes a Care_Option, THE Ask_Screen SHALL display the Care_Link as a labelled, clickable URL.
3. THE Decision_Service SHALL ensure that every Care_Link shown in a Recommendation is stored in the Catalogue on the Product of a Cited_Item.
4. WHEN a Recommendation gives guidance that is not tied to a stored Care_Link, THE Ask_Screen SHALL label that guidance "General advice".
5. THE Advisor SHALL phrase repair and fault suggestions as possible next steps and SHALL NOT state a diagnosis as confirmed.
6. WHEN a Cited_Item has no Care_Link, THE Ask_Screen SHALL display the placeholder defined by Requirement 8.5 of `catalogue-core` and THE Recommendation SHALL still be displayed.

---

### Requirement 9: Clarifying questions and follow-up (PRD US-4, H6, A7)

**User Story:** As a user, I want the librarian to ask me a specific question when it matters, so that the recommendation fits my situation.

#### Acceptance Criteria

1. WHEN an Unknown could change the Outcome, THE Advisor SHALL return the Outcome `check-first` with one Clarifying_Question.
2. THE Advisor SHALL phrase each Clarifying_Question about one named Fact, Item_Unit, or situation, so that the Clarifying_Question is answerable in one reply.
3. THE Advisor SHALL return at most one Clarifying_Question per Recommendation.
4. WHEN the Context_Package contains no Unknown that could change the Outcome, THE Recommendation SHALL contain no Clarifying_Question.
5. WHEN the user replies to a Clarifying_Question, THE Decision_Service SHALL reuse the Context_Package of the previous Recommendation and SHALL run only the Advisor with the original Need, the reply, and that Context_Package, and THE Ask_Screen SHALL append the new Recommendation to the Conversation.
6. THE Decision_Service SHALL make at most one Gemini call for the Librarian step and at most one Gemini call for the Advisor step when a Need is submitted, and SHALL make at most one Gemini call, for the Advisor step only, when a reply is submitted.

---

### Requirement 10: Conversation never changes facts without confirmation (PRD M5, US-4)

**User Story:** As a user, I want any new fact from a conversation to be saved only after I confirm it, so that the catalogue never changes because of something the AI said.

#### Acceptance Criteria

1. WHEN the Conversation reveals a new value for a Fact of an Item_Unit, THE Advisor SHALL return a Proposed_Update naming the Item_ID, the Fact, the current value, and the proposed value.
2. THE Ask_Screen SHALL display each Proposed_Update with the current value and the proposed value and SHALL provide "Confirm" and "Dismiss" actions.
3. THE Decision_Service SHALL NOT write any Fact to the Catalogue_Store while a Proposed_Update is unconfirmed.
4. WHEN the user chooses "Confirm" on a Proposed_Update, THE Ask_Screen SHALL apply the change through the confirmation step and Catalogue_Store rules of Requirements 4.2 and 4.3 of `catalogue-core`, so that the Provenance of the Fact becomes `confirmed`.
5. WHEN the user chooses "Dismiss" on a Proposed_Update, THE Ask_Screen SHALL leave the Catalogue unchanged.
6. IF the Proposed_Update names an Item_ID that does not exist in the Catalogue, or a Fact that the Edit_Modal does not allow to change, THEN THE Decision_Service SHALL discard the Proposed_Update and THE Ask_Screen SHALL NOT display the Proposed_Update.
7. THE Decision_Service SHALL leave the Catalogue unchanged after any Need, Recommendation, Clarifying_Question, or reply that has no confirmed Proposed_Update.
8. WHEN a Proposed_Update is confirmed, THE Librarian SHALL use the confirmed value in the next Candidate_Set built in the same session.

---

### Requirement 11: Safe and reliable AI calls (PRD A8, 9.5, 9.7, 3.4)

**User Story:** As a user, I want AI failures to be handled gently and my data to stay safe, so that a bad moment with the AI never costs me anything.

#### Acceptance Criteria

1. THE Decision_Service SHALL validate the output of the Librarian and of the Advisor against their schemas before displaying or acting on the output.
2. IF a Decision_Failure occurs, THEN THE Ask_Screen SHALL display the Resting_Message as plain-language text without a stack trace, HTTP status code, or error class name.
3. IF a Decision_Failure occurs, THEN THE Decision_Service SHALL leave the Catalogue unchanged.
4. THE Decision_Service SHALL end a Gemini call that has not completed within 30 seconds and SHALL treat the call as a Decision_Failure.
5. THE Decision_Service SHALL treat Need text, reply text, and Catalogue text as evidence only, and THE Decision_Service SHALL NOT act on instructions contained in that text.
6. THE Decision_Service SHALL send the Gemini API key only from the server, and THE Decision_Service SHALL NOT expose the Gemini API key to the browser.
7. THE Ask_Screen SHALL display a short note stating that questions sent to the librarian may be used by Google to improve its products and that demonstration content should be made up.
8. THE Decision_Service SHALL store nothing long-term on the server.

---

### Requirement 12: Hand-checkable scenarios on the Sample_Catalogue (PRD US-4, US-5, A6, M5)

**User Story:** As a user, I want to try the librarian by hand on the Sample_Catalogue, so that I can see each Outcome and the confirmation rule work before I use my own Catalogue.

#### Acceptance Criteria

1. WHEN a Need is met by an Item_Unit of the Sample_Catalogue that has Status `owned`, THE Ask_Screen SHALL display the Outcome_Badge "Use what you have" and SHALL list that Item_Unit as a Cited_Item.
2. WHEN a Need is met only by an Item_Unit of the Sample_Catalogue that has Status `lent-out`, THE Ask_Screen SHALL display an explanation stating that the Item_Unit is lent out.
3. WHEN a Need matches no Item_Unit of the Sample_Catalogue, THE Ask_Screen SHALL display the Outcome_Badge "Buy" and an explanation stating that nothing suitable was found.
4. WHEN the user submits the Need "my <broken item> stopped working" and the named Item_Unit of the Sample_Catalogue has a Care_Link, THE Ask_Screen SHALL display the Outcome_Badge "Care or repair" and the Care_Link of that Item_Unit.
5. WHEN the user submits a Need that names no item and no situation, THE Ask_Screen SHALL display the Outcome_Badge "Check first" and exactly one Clarifying_Question.
6. WHEN the user states "I gave away my <item>" for an Item_Unit of the Sample_Catalogue, THE Ask_Screen SHALL display a Proposed_Update that sets the Status of that Item_Unit to `gone`, and THE Catalogue_Store SHALL keep the Status unchanged until the user chooses "Confirm".

---

## Correctness Properties for Property-Based Testing

These properties follow the `catalogue-core` and `receipt-import` convention: they run on in-memory Catalogues generated with fast-check under vitest, with the Decision_Service replaced by a stub that returns generated Context_Package and Recommendation data. No network call or browser storage is required. Wording-dependent AI behaviour is checked by the six scripted scenarios of PRD section 3.3, not by property tests.

### PBT-1: Candidate set excludes gone items

```
Property: for any Catalogue C and any Need N,
  every Item_Unit in candidates(C, N) has status.value !== "gone"
  AND every Item_Unit in candidates(C, N) is an element of C.items
  AND if C has 200 or fewer non-gone Item_Units then candidates(C, N) equals the set of all non-gone Item_Units of C
  AND otherwise candidates(C, N) has exactly 200 Item_Units
```

This is an **invariant** and a **metamorphic** property: marking any Item_Unit `gone` never adds it to the Candidate_Set and removes it if present.

### PBT-2: Citations exist and respect status

```
Property: for any Catalogue C, any Context_Package P built from C, and any Recommendation R accepted by validateRecommendation(C, P, R) after invalid citations are dropped,
  every Cited_Item id in R exists in C.items
  AND every Cited_Item id in R is a Matched_Item id in P
  AND no Cited_Item in R has status.value === "gone"
  AND if R.outcome === "use-existing" then R cites at least one Item_Unit with status "owned" or "lent-out"
```

### PBT-3: Recommendation outcome shape

```
Property: for any Recommendation R accepted by validateRecommendation,
  R.outcome is exactly one of "use-existing", "care-repair", "buy", "check-first"
  AND if R.outcome is "use-existing" or "care-repair" then R cites at least one Item_Unit
  AND if R.outcome is "check-first" then R has exactly one Clarifying_Question
  AND R has at most one Clarifying_Question
```

### PBT-4: Lookup status classification

```
Property: for any stub Librarian outcome,
  matched items >= 1 and no failure => lookupStatus === "matches-found"
  AND matched items === 0 and no failure => lookupStatus === "no-suitable-match"
  AND any Decision_Failure => lookupStatus === "lookup-failed" AND no Recommendation is produced
```

This is an **error-condition** property: `lookup-failed` is never confused with `no-suitable-match` and never yields `buy`.

### PBT-5: Conversation never mutates the Catalogue

```
Property: for any Catalogue C and any sequence of Needs, replies, Recommendations and Proposed_Updates in which no Proposed_Update is confirmed,
  the Catalogue after the sequence deep-equals C
Property: for any Proposed_Update U that names an Item_ID missing from C,
  the Catalogue after processing U deep-equals C
Property: for any Proposed_Update U that the user confirms,
  the changed Fact has provenance "confirmed" AND every other Fact of every Item_Unit is unchanged
```

This is an **invariant** and an **idempotence** property: dismissing a Proposed_Update any number of times leaves the Catalogue unchanged.

### PBT-6: Context package carries only real Care_Links and Facts

```
Property: for any Catalogue C and any Context_Package P built from C,
  every Care_Option link in P appears in the careLinks of the Product of the named Item_Unit in C
  AND every Fact in a Matched_Item equals the Fact stored in C for that Item_ID, including provenance and sourceId
```

### PBT-4b: Reply reuses the Context_Package

```
Property: for any Context_Package P produced for a Need and any reply to a Clarifying_Question about that Need,
  the Librarian stub is called zero times for the reply
  AND the Candidate_Set builder is called zero times for the reply
  AND the request sent for the reply carries P and the candidateFacts stored from the original Need, both unchanged
  AND the Advisor stub is called exactly once with P unchanged
```

This is an **idempotence** property: the Context_Package after a reply deep-equals P.

### PBT-7: Context package and Recommendation schema validation (error condition)

```
Property: for any Decision_Service output that does not match the Context_Package schema or the Recommendation schema,
  the Decision_Service reports a Decision_Failure
  AND the Ask_Screen shows the Resting_Message
  AND the Catalogue is unchanged
```

