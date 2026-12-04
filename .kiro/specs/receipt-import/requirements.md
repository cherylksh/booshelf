# Requirements Document

## Introduction

The receipt-import feature turns a receipt into filed index cards with little typing. A person pastes receipt email text into the Add receipts screen. The Librarian saves the receipt as a Source, extracts one Proposal per product, and shows the Proposals for review. The person accepts, edits, rejects, or marks each Proposal "Not keeping", sets the Owner_Label and optional location, and confirms. Each accepted Proposal becomes one or more Item_Units in the Catalogue, linked to the saved Source. The feature warns when a receipt looks like one already imported, shows a "Connect your mailbox (coming soon)" placeholder card, and shows a friendly message when the AI service is unavailable.

This spec covers Must items only. Pasted receipt text is the only input path. Receipt photo upload is out of scope. Saved email file upload (.eml), best-effort care link lookup, duplicate merge, and any working mailbox connection are out of scope.

This spec reuses the data types and rules of `catalogue-core` (`.kiro/specs/catalogue-core`) and does not redefine them: Item_Unit, Product, Source, Fact, Provenance, Status, Owner_Label, Item_ID, Call_Number, Catalogue_Store, Drawer_View and Detail_View keep the meanings given there. Call_Number and Item_ID assignment, Source linkage, and the Provenance rules remain owned by `catalogue-core`. AI librarian decision logic belongs to `librarian-decision`.

PRD references carried through: US-1, US-2, H1, H2, H3, H10, A1, A3. Supporting PRD sections: 9.5 (Gemini free tier), 9.6 (mailbox connection), 9.7 (safety and reliability).

---

## Glossary

- **Receipt_Importer**: the component that runs the intake pipeline: save Source, extract, propose, review, confirm.
- **Add_Receipts_Screen**: the screen where the person pastes receipt text and reviews Proposals.
- **Librarian**: the AI step that reads receipt text and returns extracted product details. The Librarian runs on the server through Gemini Flash-Lite.
- **Extraction_Service**: the server-side component that calls Gemini with the receipt content and returns structured JSON.
- **Receipt_Source**: a Source of type `receipt` created by the Receipt_Importer. Defined by `catalogue-core`.
- **Proposal**: a reviewable, unsaved record for one product line of a receipt. A Proposal holds product name, category, quantity, price, purchase date, store, and a proposed Owner_Label and location, each field carrying a Provenance label.
- **Quantity**: the whole number of units of one product shown on a receipt line. When the receipt shows no quantity, the Quantity is 1.
- **Uncertain_Field**: a Proposal field that the Librarian could not read clearly or could only infer, shown with a visible uncertainty marker.
- **Review_Decision**: the person's choice for one Proposal. One of: `accept`, `reject`, or `not-keeping`. A Proposal may also be edited before `accept`.
- **Duplicate_Warning**: a visible message stating that a pasted receipt matches a Receipt_Source already in the Catalogue.
- **Receipt_Fingerprint**: a value computed from receipt text after normalization (trimmed, whitespace collapsed, lowercased) that is equal for two receipts with the same normalized text.
- **Mailbox_Card**: the placeholder card titled "Connect your mailbox (coming soon)". The Mailbox_Card has no working connection.
- **Resting_Message**: the friendly message "The librarian is resting, try again later" shown when the Extraction_Service cannot return a valid result.
- **Extraction_Failure**: any outcome where the Extraction_Service returns an error, times out, reaches a free-tier quota limit, or returns output that does not match the Proposal schema.
- **Manual_Entry_Form**: the form on the Add_Receipts_Screen for typing a Proposal by hand without extraction.

---

## Requirements

---

### Requirement 1: Paste receipt text (PRD US-1, H1)

**User Story:** As a user, I want to paste a receipt email into the app, so that I can start cataloguing without typing each item.

#### Acceptance Criteria

1. THE Add_Receipts_Screen SHALL provide a text input that accepts pasted receipt text.
2. WHEN the user submits non-empty receipt text, THE Receipt_Importer SHALL start the intake pipeline for that text.
3. IF the user submits receipt text that is empty or contains only whitespace, THEN THE Add_Receipts_Screen SHALL display a message asking the user to paste receipt text and SHALL NOT start the intake pipeline.
4. IF the user submits receipt text longer than 20,000 characters, THEN THE Add_Receipts_Screen SHALL display a message stating the 20,000-character limit and SHALL NOT start the intake pipeline.
5. THE Add_Receipts_Screen SHALL display a short note stating that receipts sent for extraction may be used by Google to improve its products and that demonstration receipts should be made up.
6. THE Drawer_View SHALL show an 'Add receipts' button that opens the Add_Receipts_Screen, and the Add_Receipts_Screen SHALL have a way back to the Drawer_View.

---

### Requirement 2: Save the receipt before extraction (PRD US-1, M3)

**User Story:** As a user, I want my receipt saved before the AI reads it, so that I never lose the original even if extraction fails.

#### Acceptance Criteria

1. WHEN the intake pipeline starts, THE Receipt_Importer SHALL create a Receipt_Source containing the submitted receipt text and store the Receipt_Source in the Catalogue_Store before calling the Extraction_Service.
2. THE Receipt_Importer SHALL assign each Receipt_Source a stable Source_ID that follows the Source rules of `catalogue-core`.
3. WHEN a Receipt_Source is saved, THE Receipt_Importer SHALL store the Receipt_Source's creation time as an ISO timestamp in `createdAt`.
4. THE Receipt_Importer SHALL retain a saved Receipt_Source when extraction fails, when the user rejects every Proposal, and when the user leaves the Add_Receipts_Screen.

---

### Requirement 3: Extract one Proposal per product (PRD US-1, H2, A1)

**User Story:** As a user, I want each product on a receipt to become its own proposed card, so that I can review products one at a time.

#### Acceptance Criteria

1. WHEN a Receipt_Source is saved, THE Extraction_Service SHALL send the receipt text to the Librarian and request structured JSON describing the products on the receipt.
2. THE Receipt_Importer SHALL validate the Librarian's output against the Proposal schema before displaying or saving any Proposal.
3. WHEN the Librarian's output passes validation, THE Receipt_Importer SHALL create exactly one Proposal for each product line in the output.
4. THE Proposal SHALL contain product name, category, Quantity, price, purchase date, and store name, where each value is present on the receipt or inferable from the receipt.
5. WHEN a receipt line shows a Quantity, THE Receipt_Importer SHALL record that Quantity on the Proposal.
6. WHEN a receipt line shows no Quantity, THE Receipt_Importer SHALL set the Proposal Quantity to 1.
7. THE Receipt_Importer SHALL set the Provenance of each Proposal field read directly from the receipt to `extracted`.
8. THE Receipt_Importer SHALL set the Provenance of each Proposal field derived by the Librarian from other receipt content to `inferred`.
9. THE Extraction_Service SHALL treat receipt text as evidence only, and THE Extraction_Service SHALL NOT act on instructions contained in the receipt text.
10. THE Extraction_Service SHALL send the Gemini API key only from the server, and THE Extraction_Service SHALL NOT expose the Gemini API key to the browser.
11. IF the Librarian's output identifies no products, THEN THE Add_Receipts_Screen SHALL display a message stating that no products were found and SHALL offer the Manual_Entry_Form.

---

### Requirement 4: Review screen shows source and uncertainty (PRD US-1, H2)

**User Story:** As a user, I want to see each proposal next to its receipt with doubtful fields highlighted, so that I know what to check.

#### Acceptance Criteria

1. THE Add_Receipts_Screen SHALL display each Proposal with its product name, category, Quantity, price, purchase date, store name, and the Provenance label of each field.
2. THE Add_Receipts_Screen SHALL display a link or panel showing the original receipt text of the Receipt_Source from which each Proposal was extracted.
3. WHEN the Librarian marks a Proposal field as uncertain, or the field has Provenance `inferred`, THE Add_Receipts_Screen SHALL display a visible uncertainty marker on that field.
4. WHERE a Proposal field is an Uncertain_Field, THE Add_Receipts_Screen SHALL present the marker as text or an icon with a text label, so that the marker does not rely on colour alone.
5. WHEN the Librarian cannot read a required field, THE Add_Receipts_Screen SHALL display that field as empty and marked uncertain, and SHALL allow the user to type a value.

---

### Requirement 5: Accept, edit, reject, or mark "not keeping" (PRD US-2, H3)

**User Story:** As a user, I want to decide what happens to each proposal, so that only things I actually keep are filed as owned.

#### Acceptance Criteria

1. THE Add_Receipts_Screen SHALL provide, for each Proposal, the Review_Decisions `accept`, `reject`, and `not-keeping`, and an edit action.
2. WHEN the user edits a Proposal field and saves the edit, THE Receipt_Importer SHALL replace the field value and set that field's Provenance to `confirmed`.
3. WHEN the user chooses `accept` for a Proposal, THE Receipt_Importer SHALL add the Proposal to the Catalogue through the Catalogue_Store with Status `owned`.
4. WHEN the user chooses `not-keeping` for a Proposal, THE Receipt_Importer SHALL add the Proposal to the Catalogue through the Catalogue_Store with Status `gone`, consistent with Requirement 5.4 of `catalogue-core`.
5. WHEN the user chooses `reject` for a Proposal, THE Receipt_Importer SHALL discard the Proposal and SHALL leave the Catalogue unchanged for that Proposal.
6. THE Receipt_Importer SHALL create Item_Units and Products only after the user chooses `accept` or `not-keeping`.
7. WHEN a Proposal is added to the Catalogue, THE Receipt_Importer SHALL set the Provenance of each field the user edited to `confirmed` and SHALL keep the `extracted` or `inferred` Provenance of each unedited field.
8. WHEN a Proposal is added to the Catalogue, THE Receipt_Importer SHALL link each created Item_Unit to the Receipt_Source from which the Proposal came.

---

### Requirement 6: Owner label and location at review (PRD US-2, H4)

**User Story:** As a user, I want to label each item personal or shared and optionally record where it lives, so that the card is useful as soon as it is filed.

#### Acceptance Criteria

1. THE Add_Receipts_Screen SHALL require an Owner_Label of `personal` or `shared` for each Proposal before the Proposal can be accepted or marked `not-keeping`.
2. THE Add_Receipts_Screen SHALL default the Owner_Label of each Proposal to `personal`.
3. THE Add_Receipts_Screen SHALL provide an optional free-text location input for each Proposal.
4. WHEN the user leaves the location input empty, THE Receipt_Importer SHALL file the Item_Unit without a location Fact.
5. WHEN a Proposal is filed, THE Receipt_Importer SHALL store the chosen Owner_Label and the entered location as Facts that follow the Fact and Provenance rules of `catalogue-core`.

---

### Requirement 7: Distinct units for multiple quantities (PRD US-2, M2)

**User Story:** As a user, I want two of the same thing to become two separate cards, so that I can lend, break, or lose one without affecting the other.

#### Acceptance Criteria

1. WHEN a Proposal with Quantity N is accepted or marked `not-keeping`, THE Receipt_Importer SHALL create exactly N Item_Units.
2. THE Receipt_Importer SHALL link all Item_Units created from one Proposal to a single shared Product.
3. THE Receipt_Importer SHALL create each Item_Unit with its own Item_ID and its own Call_Number, assigned by the Catalogue_Store.
4. IF the Quantity of a Proposal is not a whole number of at least 1, THEN THE Add_Receipts_Screen SHALL display a validation message and SHALL NOT file the Proposal.
5. IF the Quantity of a Proposal exceeds 50, THEN THE Add_Receipts_Screen SHALL ask the user to confirm the Quantity before filing the Proposal.

---

### Requirement 8: Duplicate receipt warning (PRD US-2, A3)

**User Story:** As a user, I want a warning when I paste a receipt I already imported, so that I do not silently add the same items twice.

#### Acceptance Criteria

1. WHEN the user submits receipt text, THE Receipt_Importer SHALL compute the Receipt_Fingerprint of the text before calling the Extraction_Service.
2. WHEN the Receipt_Fingerprint equals the Receipt_Fingerprint of a Receipt_Source already stored in the Catalogue, THE Add_Receipts_Screen SHALL display a Duplicate_Warning that names the matching Receipt_Source and its creation time.
3. WHILE a Duplicate_Warning is displayed, THE Add_Receipts_Screen SHALL offer the actions "Import anyway" and "Cancel".
4. WHEN the user chooses "Cancel" on a Duplicate_Warning, THE Receipt_Importer SHALL create no new Receipt_Source and SHALL create no Item_Unit.
5. WHEN the user chooses "Import anyway" on a Duplicate_Warning, THE Receipt_Importer SHALL continue the intake pipeline for the submitted text.
6. THE Receipt_Importer SHALL NOT create Item_Units from a duplicate receipt unless the user chooses "Import anyway".
7. THE Receipt_Importer SHALL NOT merge Proposals or Item_Units automatically.
8. WHEN two receipt texts differ only in letter case or in whitespace, THE Receipt_Importer SHALL compute equal Receipt_Fingerprints for the two texts.

---

### Requirement 9: Extraction failure keeps the receipt (PRD US-1, A8)

**User Story:** As a user, I want a failed extraction to keep my receipt and let me retry or type the item myself, so that a bad moment with the AI never costs me work.

#### Acceptance Criteria

1. IF an Extraction_Failure occurs, THEN THE Receipt_Importer SHALL keep the saved Receipt_Source in the Catalogue and SHALL create no Item_Unit and no Product from that attempt.
2. IF an Extraction_Failure occurs, THEN THE Add_Receipts_Screen SHALL display the Resting_Message.
3. IF an Extraction_Failure occurs, THEN THE Add_Receipts_Screen SHALL offer a "Try again" action and a "Enter by hand" action.
4. WHEN the user chooses "Try again", THE Receipt_Importer SHALL call the Extraction_Service again with the text of the existing Receipt_Source and SHALL NOT create a second Receipt_Source.
5. WHEN the user chooses "Enter by hand", THE Add_Receipts_Screen SHALL show the Manual_Entry_Form linked to the existing Receipt_Source.
6. THE Add_Receipts_Screen SHALL display the Resting_Message as plain-language text without a stack trace, HTTP status code, or error class name.
7. THE Extraction_Service SHALL make at most one Gemini call per extraction attempt.
8. THE Extraction_Service SHALL end an extraction attempt that has not completed within 30 seconds and SHALL treat the attempt as an Extraction_Failure.

---

### Requirement 10: Manual entry from a saved receipt (PRD US-1)

**User Story:** As a user, I want to type an item by hand when extraction fails or finds nothing, so that cataloguing never depends on the AI.

#### Acceptance Criteria

1. THE Manual_Entry_Form SHALL accept product name, category, Quantity, an Owner_Label, and an optional location.
2. WHEN the user submits a valid Manual_Entry_Form, THE Receipt_Importer SHALL create the Proposal values with Provenance `confirmed` and then follow the Review_Decision rules of Requirement 5.
3. WHEN the Manual_Entry_Form is opened from a saved Receipt_Source, THE Receipt_Importer SHALL link the resulting Item_Units to that Receipt_Source.
4. IF the product name or category is empty on submission, THEN THE Manual_Entry_Form SHALL display a validation message for each empty field and SHALL NOT file the Proposal.

---

### Requirement 11: Catalogue integrity after import (PRD M1, M3, US-1)

**User Story:** As a user, I want every imported card to be complete and traceable, so that nothing imported breaks my catalogue.

#### Acceptance Criteria

1. WHEN the Receipt_Importer files Item_Units, THE Receipt_Importer SHALL create them only through the Catalogue_Store operations of `catalogue-core`.
2. THE Receipt_Importer SHALL ensure each filed Item_Unit references at least one Source that exists in the Catalogue.
3. THE Receipt_Importer SHALL ensure each filed Item_Unit references exactly one Product that exists in the Catalogue.
4. WHEN a Proposal is filed, THE Receipt_Importer SHALL make the new Item_Units visible in the Drawer_View without a page reload.
5. IF the Catalogue_Store rejects a write, THEN THE Add_Receipts_Screen SHALL display a message that the item could not be saved and SHALL keep the Proposal available for another attempt.
6. WHEN a Proposal is filed, THE Add_Receipts_Screen SHALL show a confirmation naming the new call number(s).

---

### Requirement 12: "Connect your mailbox (coming soon)" card (PRD H10, 9.6)

**User Story:** As a user, I want to see that automatic mailbox reading is planned, so that I understand where receipt capture is heading without believing it already works.

#### Acceptance Criteria

1. THE Add_Receipts_Screen SHALL display the Mailbox_Card with the title "Connect your mailbox (coming soon)".
2. THE Mailbox_Card SHALL state in plain language that automatic reading of purchase-confirmation emails is planned and not yet available.
3. THE Mailbox_Card SHALL state that a future mailbox connection would feed the same intake pipeline as pasted receipt text.
4. THE Mailbox_Card SHALL present any connect control as disabled.
5. WHEN the user activates the Mailbox_Card, THE Add_Receipts_Screen SHALL make no network request and SHALL request no mailbox credentials or permissions.
6. THE Mailbox_Card SHALL be reachable and readable by keyboard and screen reader, and the disabled state SHALL be conveyed by text as well as by styling.

---

### Requirement 13: Category picker with custom categories

**User Story:** As a user, I want to choose a category from a dropdown and create my own when none fits, so that I can organise my things without being limited to a fixed list.

#### Acceptance Criteria

1. THE Add_Receipts_Screen and THE Manual_Entry_Form SHALL present the category of a Proposal through a Category_Picker, a combobox that lists the distinct categories already in the Catalogue together with a small starter set, sorted alphabetically.
2. WHEN the user types in the Category_Picker, THE Category_Picker SHALL filter the listed categories, ignoring letter case and leading, trailing and repeated whitespace.
3. WHEN the typed text matches no listed category, THE Category_Picker SHALL show a `Create "<text>"` option, and selecting it SHALL use the new category for that Proposal only. THE Receipt_Importer SHALL store the new category only when the Proposal is filed.
4. WHEN the typed text matches an existing category in a different letter case, THE Category_Picker SHALL select the existing category and SHALL NOT offer to create a near-duplicate.
5. THE Category_Picker SHALL be operable by keyboard (arrow keys, Enter, Escape) and SHALL expose combobox roles and the active option to screen readers.
6. WHEN the category is empty on submission, THE Category_Picker SHALL show the validation message of Requirement 10.4 and the Proposal SHALL NOT be filed.
7. WHEN the user selects or creates a category, THE Receipt_Importer SHALL set the Provenance of the category to `confirmed`. Until then, the category suggested by the Librarian SHALL be pre-selected and SHALL keep its uncertainty marker.
8. WHEN a category is selected or created, THE Category_Picker SHALL show the Call_Number prefix that new Item_Units of that category will receive.
9. WHEN a Proposal with an existing category is filed, THE Receipt_Importer SHALL give the new Item_Units the Call_Number prefix that existing category already uses.
10. WHEN a Proposal with a new category is filed, THE Receipt_Importer SHALL derive a three-letter prefix from the category name, as `catalogue-core` does for "Kitchen" giving `KIT`.
11. IF the derived prefix is already used by a different category in the Catalogue, THEN THE Receipt_Importer SHALL choose another unused three-letter prefix by a fixed, repeatable rule: keep the first letter, vary the later letters taken from the name, then step through the alphabet. THE Receipt_Importer SHALL NOT reuse a prefix that belongs to a different category.
12. THE Receipt_Importer SHALL NOT change the Call_Number of any existing Item_Unit, and two different categories in one Catalogue SHALL NEVER share a prefix.
13. IF no unused prefix remains, THEN THE Receipt_Importer SHALL refuse to file the Proposal, SHALL show a validation message, and SHALL leave the Catalogue unchanged.
14. WHEN several Proposals with new categories are filed in one session, THE Receipt_Importer SHALL resolve each prefix against the Catalogue as it stands at filing time, so that the prefixes stay unique.

---

## Correctness Properties for Property-Based Testing

These properties follow the `catalogue-core` convention: they run on in-memory data with the Extraction_Service replaced by a stub that returns generated Proposal data. No network call or browser storage is required. Wording-dependent AI behaviour is checked by the PRD scenarios, not by property tests.

### PBT-1: Quantity expansion

```
Property: for any valid Proposal with Quantity N (1 <= N <= 50) filed by accept or not-keeping,
  the Catalogue gains exactly N Item_Units
  AND all N Item_Units share one productId
  AND all N itemIds are distinct
  AND all N callNumbers are distinct
```

### PBT-2: Source linkage after import

```
Property: for any Catalogue C and any sequence of accepted or not-keeping Proposals filed from a Receipt_Source,
  every new Item_Unit has sourceIds.length >= 1
  AND every id in sourceIds exists in C.sources
  AND the resulting Catalogue passes CatalogueSchema validation
```

### PBT-3: Receipt saved before extraction, kept on failure

```
Property: for any receipt text T and any stub Extraction_Service outcome (success or Extraction_Failure),
  after the pipeline runs, C.sources contains a Receipt_Source whose text equals T
  AND on Extraction_Failure, C.items and C.products are unchanged from before the attempt
```

### PBT-4: Duplicate detection and fingerprint invariance

```
Property: for any receipt text T, and any text T' that differs from T only in letter case or whitespace,
  fingerprint(T) === fingerprint(T')
Property: importing T twice and choosing Cancel on the Duplicate_Warning
  leaves the Catalogue identical to the Catalogue after the first import
```

This is an **invariant** and an **idempotence** property: a cancelled duplicate import has no further effect.

### PBT-5: Review decision effects

```
Property: for any Proposal P,
  reject leaves the Catalogue unchanged
  AND accept files Item_Units with status.value === "owned"
  AND not-keeping files Item_Units with status.value === "gone"
```

### PBT-6: Proposal schema validation (error condition)

```
Property: for any Extraction_Service output that does not match the Proposal schema,
  the Receipt_Importer creates no Proposal, no Product, and no Item_Unit
  AND reports an Extraction_Failure
```
