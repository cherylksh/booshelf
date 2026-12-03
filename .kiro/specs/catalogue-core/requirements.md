# Requirements Document

## Introduction

The catalogue-core feature is the persistent ownership memory at the heart of Booshelf. It stores every owned item as a structured record (an "index card") with stable identity, full provenance on every fact, and a browseable drawer UI that mirrors the visual language of a library card catalogue. Each visitor's catalogue lives entirely in their own browser, seeded from a bundled sample catalogue of about 15 made-up items. The feature covers item storage, search and browse, item detail and editing, status tracking, and ZIP export — but not receipt extraction (handled by `receipt-import`) nor the AI librarian decision logic (handled by `librarian-decision`).

PRD references carried through: US-3, US-6, H4, H5, H7, M1, M2, M3, M4, M5, M6.

---

## Glossary

- **Catalogue**: the complete set of Item_Units stored in the visitor's browser for one session.
- **Item_Unit**: one owned physical unit (what a person actually has on a shelf). Corresponds to PRD M2: a unit is distinct from the product model it belongs to.
- **Product**: the model or type description shared by one or more Item_Units (e.g. brand, model name, category). An Item_Unit references exactly one Product.
- **Call_Number**: a stable, human-readable identifier assigned to each Item_Unit at creation time, formatted as `{CATEGORY_CODE}-{FOUR_DIGIT_SEQUENCE}` (e.g. `KIT-0007`). Call numbers never change and never depend on filenames.
- **Item_ID**: a stable, opaque string identifier (e.g. UUID) assigned at creation and never reassigned, independent of call number and filename. Corresponds to PRD M1.
- **Fact**: a single data field on an Item_Unit or Product (e.g. purchase price, condition). Every Fact carries a **Provenance** label.
- **Provenance**: the origin and confidence state of a Fact. One of: `extracted` (came from a receipt without human review), `inferred` (derived by the system from other facts), or `confirmed` (explicitly accepted or typed by the person).
- **Source**: a saved receipt or other input document that one or more Item_Units reference. Each Source has a stable Source_ID.
- **Status**: the lifecycle state of an Item_Unit. One of: `owned`, `lent-out`, `broken`, or `gone`.
- **Owner_Label**: whether an Item_Unit belongs to one person (`personal`) or the household (`shared`).
- **Care_Link**: a URL pointing to an official manufacturer care guide or support page associated with a Product.
- **Export_ZIP**: a downloadable ZIP archive of the full Catalogue in a provider-independent file format.
- **Sample_Catalogue**: a bundled set of about 15 pre-populated Item_Units loaded into every new visitor's browser on first use.
- **Drawer_View**: the main catalogue screen, styled as a visual card drawer, showing one index card per Item_Unit.
- **Detail_View**: the full single-card screen showing all Facts, Provenance labels, Care_Links, and Source references for one Item_Unit.
- **Edit_Modal**: the confirmation-gated UI for changing Owner_Label, condition, location, or Status on an Item_Unit.
- **Catalogue_Store**: the browser-side persistence layer (localStorage or IndexedDB) that holds the Catalogue between page loads.

---

## Requirements

---

### Requirement 1: Stable item identity (PRD M1, M2)

**User Story:** As a user, I want every item in my catalogue to have a stable identity so that links, exports, and history never break when I rename or reorganise things.

#### Acceptance Criteria

1. THE Catalogue_Store SHALL assign each Item_Unit a unique Item_ID at creation time and SHALL NOT change that Item_ID for the lifetime of the Item_Unit.
2. THE Catalogue_Store SHALL assign each Item_Unit a unique Call_Number at creation time and SHALL NOT change that Call_Number for the lifetime of the Item_Unit.
3. THE Catalogue_Store SHALL store Product data separately from Item_Unit data, with each Item_Unit referencing exactly one Product by a stable Product_ID.
4. WHEN a user renames, moves, or edits any field of an Item_Unit, THE Catalogue_Store SHALL preserve the original Item_ID and Call_Number unchanged.
5. THE Catalogue_Store SHALL format every Call_Number as a category code in uppercase letters followed by a hyphen and a four-digit zero-padded sequence number (e.g. `KIT-0007`).
6. THE Catalogue_Store SHALL guarantee that no two Item_Units in the same Catalogue share the same Item_ID.
7. THE Catalogue_Store SHALL guarantee that no two Item_Units in the same Catalogue share the same Call_Number.

---

### Requirement 2: Fact provenance tracking (PRD M3)

**User Story:** As a user, I want to know where every piece of information about my items came from so that I can trust or correct it.

#### Acceptance Criteria

1. THE Catalogue_Store SHALL store a Provenance label alongside every Fact on every Item_Unit and Product.
2. THE Catalogue_Store SHALL set the Provenance of a Fact created by receipt extraction to `extracted`.
3. THE Catalogue_Store SHALL set the Provenance of a Fact derived by the system from other facts to `inferred`.
4. THE Catalogue_Store SHALL set the Provenance of a Fact explicitly entered or accepted by the user to `confirmed`.
5. WHEN a user confirms or overwrites an `extracted` or `inferred` Fact, THE Catalogue_Store SHALL update that Fact's Provenance to `confirmed`.
6. THE Detail_View SHALL display the Provenance label of every Fact shown to the user.
7. THE Catalogue_Store SHALL enforce that every Fact's Provenance is one of `extracted`, `inferred`, or `confirmed`, and SHALL reject any attempt to store a Fact with an unlisted Provenance value.

---

### Requirement 3: Source linkage (PRD M3, US-3)

**User Story:** As a user, I want each item card to link back to the receipt it came from so that I can verify or recheck the original document.

#### Acceptance Criteria

1. THE Catalogue_Store SHALL require every Item_Unit to reference at least one Source by Source_ID.
2. THE Catalogue_Store SHALL store each Source with a stable Source_ID that does not change when files are renamed or the Catalogue is exported and re-imported.
3. THE Detail_View SHALL display the Source reference(s) of an Item_Unit alongside the other Facts.
4. IF an Item_Unit is added manually without a receipt, THEN THE Catalogue_Store SHALL create a synthetic Source of type `manual-entry` and link it to that Item_Unit.
5. THE Catalogue_Store SHALL not delete a Source while any Item_Unit still references it.
6. WHEN the user clicks a Source reference in the Detail_View, THE SYSTEM SHALL show the original receipt text (or "Added by hand" for a manual-entry source).

---

### Requirement 4: Edit with confirmation (PRD M4, M5, H4)

**User Story:** As a user, I want to edit an item's label, condition, location, or status and have those changes take effect immediately — but only after I confirm them.

#### Acceptance Criteria

1. THE Edit_Modal SHALL allow the user to change the Owner_Label, condition, location, and Status of an Item_Unit.
2. WHEN a user submits an edit in the Edit_Modal, THE Edit_Modal SHALL present a confirmation step showing the before and after values before saving.
3. WHEN a user confirms an edit, THE Catalogue_Store SHALL write the new value and set that Fact's Provenance to `confirmed`.
4. WHEN a user cancels an edit before confirming, THE Catalogue_Store SHALL leave the existing Fact value and Provenance unchanged.
5. WHEN a confirmed edit is saved, THE Catalogue_Store SHALL make the updated value available to all subsequent queries and AI context-package reads in the same session.
6. THE Catalogue_Store SHALL not apply any change to an Item_Unit Fact that originates from an AI conversation turn without an explicit user confirmation action in the Edit_Modal.

---

### Requirement 5: Status field and "gone" exclusion (PRD US-3, H4)

**User Story:** As a user, I want to mark items as owned, lent out, broken, or gone so that the catalogue reflects reality and gone items are never wrongly suggested.

#### Acceptance Criteria

1. THE Catalogue_Store SHALL enforce that every Item_Unit has a Status value that is one of `owned`, `lent-out`, `broken`, or `gone`.
2. THE Edit_Modal SHALL allow the user to change the Status of an Item_Unit to any of the four permitted values.
3. WHEN the librarian-decision component requests a list of candidate items for a recommendation, THE Catalogue_Store SHALL exclude all Item_Units whose Status is `gone`.
4. WHEN the user marks an item "Not keeping" during receipt review, THE Catalogue_Store SHALL save it with Status gone.
5. THE Drawer_View SHALL display a visible status badge on each index card showing the Item_Unit's current Status.
6. THE Detail_View SHALL display the current Status of an Item_Unit with its Provenance label.

---

### Requirement 6: Owner label and optional fields (PRD H4)

**User Story:** As a user, I want to label each item as personal or shared and optionally record its condition and location so that the catalogue accurately reflects my household.

#### Acceptance Criteria

1. THE Catalogue_Store SHALL enforce that every Item_Unit has an Owner_Label value that is one of `personal` or `shared`.
2. THE Edit_Modal SHALL allow the user to change the Owner_Label of an Item_Unit.
3. THE Catalogue_Store SHALL allow an Item_Unit to store an optional free-text condition field (e.g. "good", "worn").
4. THE Catalogue_Store SHALL allow an Item_Unit to store an optional free-text location field (e.g. "garage shelf", "living room").
5. THE Detail_View SHALL display Owner_Label, condition (when present), and location (when present), each with its Provenance label.

---

### Requirement 7: Drawer view and search (PRD US-3, H5)

**User Story:** As a user, I want to browse my catalogue as a visual card drawer and filter it quickly so that I can find any item without scrolling through everything.

#### Acceptance Criteria

1. THE Drawer_View SHALL display one index card per Item_Unit, showing the Call_Number, product name, category, and Status badge.
2. THE Drawer_View SHALL present cards in a visual style that resembles a library card drawer (index-card proportions, typed-label aesthetic).
3. THE Drawer_View SHALL include a search input that filters displayed cards in real time.
4. WHEN a search query is entered, THE Drawer_View SHALL show only Item_Units whose product name, category, or any indexed keyword contains the query string (case-insensitive).
5. WHEN a user selects a card in the Drawer_View, THE Drawer_View SHALL navigate to the Detail_View for that Item_Unit.
6. THE Drawer_View SHALL remain functional and return accurate results for a Catalogue containing up to 500 Item_Units.

---

### Requirement 8: Item detail view (PRD US-3, H5, M3)

**User Story:** As a user, I want to open a full item card and see all the facts, their sources, and care links in one place so that I have everything I need to decide what to do with an item.

#### Acceptance Criteria

1. THE Detail_View SHALL display all stored Facts for the Item_Unit and its associated Product, each with its Provenance label.
2. THE Detail_View SHALL display all Care_Links associated with the Item_Unit's Product as labelled, clickable URLs.
3. THE Detail_View SHALL display the Source reference(s) for the Item_Unit with enough information for the user to identify the originating receipt.
4. THE Detail_View SHALL provide access to the Edit_Modal for editable fields (Owner_Label, condition, location, Status).
5. WHEN no Care_Link is present for a Product, THE Detail_View SHALL display a visible placeholder indicating that no care information is available.

---

### Requirement 9: Sample catalogue (PRD section 5, 9.1)

**User Story:** As a first-time visitor, I want to see a pre-populated catalogue so that I can explore the app immediately without adding anything.

#### Acceptance Criteria

1. THE Catalogue_Store SHALL seed the browser with the Sample_Catalogue on the first visit, before any user action.
2. THE Sample_Catalogue SHALL contain about 15 made-up items across several categories, with at least one lent-out, one broken and one gone item. Every Care_Link SHALL be a general care page that opens correctly and names no real brand.
3. THE Sample_Catalogue SHALL set the Provenance of all pre-populated facts to `confirmed`.
4. THE Sample_Catalogue SHALL include at least one synthetic Source of type `sample-data` referenced by every pre-populated Item_Unit.
5. WHEN the Catalogue_Store already contains data from a previous session, THE Catalogue_Store SHALL NOT overwrite it with the Sample_Catalogue.

---

### Requirement 10: Export ZIP (PRD US-6, H7, M6)

**User Story:** As a user, I want to export my catalogue as a ZIP file so that I or any AI can read it without depending on this app.

#### Acceptance Criteria

1. THE Export_ZIP SHALL be downloadable from the app by a single user action.
2. THE Export_ZIP SHALL contain the following top-level entries: `README.md`, `schema.json`, an `items/` directory, and a `sources/` directory.
3. THE Export_ZIP `README.md` SHALL contain a plain-English description of the archive structure sufficient for a human or an AI to interpret the contents without access to this app.
4. THE Export_ZIP `schema.json` SHALL contain a versioned, machine-readable description of the Item_Unit and Product record format.
5. THE Export_ZIP `items/` directory SHALL contain exactly one Markdown file per Item_Unit, named after the Item_Unit's Call_Number (e.g. `KIT-0007.md`).
6. Each item Markdown file SHALL contain all stored Facts with their Provenance labels in a structured header section, followed by a human-readable notes section.
7. THE Export_ZIP `sources/` directory SHALL contain all Source files (receipt images and extracted text files) referenced by any Item_Unit in the Catalogue.
8. WHEN a Source file is not available as a binary (e.g. it was a paste of text), THE Export_ZIP SHALL include a plain-text file for that Source in the `sources/` directory.
9. THE Export_ZIP SHALL use documented, provider-independent file formats (Markdown and JSON) so that the contents can be read by any AI or tool without access to this app or any proprietary format.
10. WHEN re-imported into the app, the Export_ZIP SHALL restore the Catalogue to a state where every Item_ID, Call_Number, Fact value, and Provenance label matches the state at the time of export.
11. THE app SHALL provide re-import only as an internal function used by tests. No import button or import screen is required in this spec.

---

### Requirement 11: Export–import round-trip and data integrity (PRD M6, US-6, section 9.8 PBT rules)

**User Story:** As a user, I want confidence that exporting and re-importing my catalogue produces an identical result so that I never lose data through the portability workflow.

#### Acceptance Criteria

1. FOR ALL valid Catalogue states, exporting the Catalogue to a ZIP and then re-importing that ZIP SHALL produce a Catalogue where every Item_Unit has the same Item_ID, Call_Number, all Fact values, and all Provenance labels as the original.
2. FOR ALL valid Catalogue states, every Item_Unit in the Catalogue SHALL reference at least one Source by a valid Source_ID that is present in the Catalogue.

---

## Correctness Properties for Property-Based Testing

The following properties are framed for a PBT framework (e.g. [fast-check](https://fast-check.dev/) in TypeScript). Each property operates on in-memory Catalogue data structures, with the export/import pipeline exercised as pure functions over serialized bytes — no browser storage or network calls required.

### PBT-1: Export→import round-trip

```
Property: for any arbitrarily generated Catalogue C,
  importZip(exportZip(C)) produces a Catalogue C′ such that
  - C′.items has the same length as C.items
  - for every item i in C.items, there exists an item i′ in C′.items where
      i′.itemId === i.itemId
      i′.callNumber === i.callNumber
      deep_equal(i′.facts, i.facts)        // values and provenance labels
      deep_equal(i′.sourceIds, i.sourceIds)
  - C′.sources has the same set of Source_IDs as C.sources
```

This is a **round-trip property** (encode/decode inverse). It MUST be included for any serializer or file-format writer.

### PBT-2: Source linkage invariant

```
Property: for any arbitrarily generated Catalogue C,
  for every item i in C.items,
    i.sourceIds.length >= 1
    AND for every id in i.sourceIds,
      C.sources contains a Source with Source_ID === id
```

This is an **invariant**: a structural constraint that must hold over the entire catalogue after any mutation.


