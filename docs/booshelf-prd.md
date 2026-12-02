# Booshelf: Product Requirements Document

**Version:** 3.0 (build-ready)
**Date:** 30 Nov 2026
**Hackathon:** Kiroween 2026, **Resurrection** category. Solo entry, no bonus prizes.
**Submission deadline:** **Friday 4 Dec 2026, 2:00 pm Pacific** (no extensions)
**Build time:** about 4 hours a night: 2.5 nights of building, then 1.5 nights for polish, README, video and write-up
**One-line pitch:** The library card catalogue, resurrected as an AI librarian for the things you own, so you (and your AI agents) check your own shelves before buying something new.

Companion docs (kept separate on purpose):
- `kiro-usage-plan.md`: how Kiro is used (specs, steering, hooks, tests, MCP, write-up)
- `demo-video-plan.md`: the under-3-minute video
- `build-plan.md`: night-by-night plan

---

## 0. Decisions made (30 Nov)

| Topic | Decision |
|---|---|
| Email receipts | No live inbox login in the build. Receipt emails come in by **pasting text or uploading a saved email file**. The app and write-up make clear that an **automatic mailbox connection is designed for and plugs into the same pipeline** (section 9.6). |
| Storage | Each visitor's catalogue lives **in their own browser**, pre-loaded with a sample catalogue. No accounts, no login. **Export** produces the portable files. |
| ZIP import, duplicate merge | Nice-to-have only. Duplicates are **flagged**, not merged. |
| Evaluation | **6 scripted scenarios** instead of ~12. |
| MCP connector for other agents | **Lowest-priority Stretch.** Default: described in the write-up as the next step, not built. |
| AI model | **Google Gemini Flash-Lite, free tier**, called only from the server. |
| Hosting | **Vercel**. |
| Target device | **Desktop browser.** |
| Public name | **Booshelf**. |

---

## 1. Product summary

### 1.1 Vision

A dependable, portable memory of what a person owns, kept by an AI librarian, that helps people and their agents decide whether to **buy**, **use something they already own**, or **care for / repair** what they have.

### 1.2 Problem

People don't keep an inventory of their things because it takes too much effort. Purchase details, product info and care instructions are scattered across receipts, inboxes and memory. So people forget what they own, can't find care information, and buy things they don't need. As AI shopping agents become common, an agent with no knowledge of what you already own could make this worse. (This last point is a hypothesis, not a proven outcome.)

### 1.3 Who it's for

Anyone who wants help remembering, finding, caring for, or deciding about things they own, without keeping a spreadsheet. The MVP is **one person's catalogue**, with each item labelled **personal** or **shared** (household). No multi-user households.

### 1.4 Resurrection concept

The revived technology is the **library card catalogue**. Its classic goals map directly to the product:

| Card catalogue goal | Booshelf |
|---|---|
| **Identify** what the library holds | Know which possessions exist and what they are |
| **Collocate** related holdings | Find related items by category, attribute or purpose ("what do I own that can cut wood?") |
| **Evaluate** the options | Weigh existing items, care/repair, or buying, with evidence |

Modern twist: receipts do the cataloguing for you, an AI librarian answers questions, and the catalogue is a portable file set any AI can read.

Visual language: index cards, a card drawer, typed labels, and a **call number** on every item (for example `KIT-0007` for kitchen item 7). Halloween flavour stays light (a ghostly librarian, a cobwebbed drawer) so it never gets in the way of clarity.

---

## 2. Hackathon fit

### 2.1 Judging (each criterion is 20%)

| Criterion | How Booshelf earns it |
|---|---|
| **Potential impact** | Fewer unnecessary purchases, more repair and reuse; ownership memory for AI shopping agents. |
| **Technological implementation** (mainly how well Kiro was used) | Spec-driven build, steering, hooks, property-based tests on the catalogue rules, MCP during the build. Details in `kiro-usage-plan.md`. |
| **Design** | Card-catalogue interface that is clear first and themed second; accessible core flows. |
| **Innovation / idea** | Reviving the card catalogue as agent memory; portable, model-independent files. |
| **Presentation** | One clear story in the video (`demo-video-plan.md`) and a specific write-up. |

Stage one is pass/fail on: idea is viable, fits Resurrection, and actually uses Kiro.

### 2.2 Submission checklist

- [ ] Public **GitHub** repo with all code, assets and setup instructions in the README
- [ ] Open source **LICENSE** file (MIT), visible in the repo's About section
- [ ] **`/.kiro` folder at the repo root** with specs, hooks and steering. Never add it to `.gitignore`.
- [ ] **Live app URL** on Vercel that works without login, free and open until 29 Jan 2027
- [ ] **Text description** of features (reuse section 5)
- [ ] **Demo video** under 3 minutes, public on YouTube, shown in a desktop browser, no copyrighted music or third-party logos/trademarks visible (watch for brand names on receipts)
- [ ] **Kiro write-up**
- [ ] Category: **Resurrection**

### 2.3 Key dates (Pacific time)

| When | What |
|---|---|
| Tue 1 Dec, 12:00 pm | Kiro credit request deadline (done) |
| Fri 4 Dec | Kiro credits must be redeemed |
| **Fri 4 Dec, 2:00 pm** | **Submission closes** |
| 16 Dec to 29 Jan | Judging. App must stay up and free. |

### 2.4 Rules to remember

- All work must be built during the submission period (from 30 Oct 2026). Frameworks and starter templates are fine; disclose any other pre-existing code.
- Use third-party APIs and data (including Gemini) within their terms.
- Receipts in the demo should be made up or cleaned of real store logos and personal details.

---

## 3. Goals and success measures

### 3.1 Priorities

1. **Decision quality:** recommendations that use what the person owns, with evidence.
2. **Low cataloguing effort:** turning receipts into records with little typing.
3. **Care/repair usefulness:** official care or support info offered as an alternative to replacing.

### 3.2 Measures (reported in the write-up, not promised as targets)

| Measure | Definition |
|---|---|
| Supported decision rate | Scenarios with an appropriate, evidence-backed next step ÷ scenarios run |
| Usable record rate | Correct, source-linked records created ÷ eligible receipt lines submitted |
| Active time per item | Time spent reviewing/correcting one item (waiting time counted separately) |
| Care/repair hit rate | Care scenarios with an applicable, sourced next step ÷ care scenarios run |

A **usable record** identifies the item well enough to use, links to its receipt, and records whether the person is keeping it.

### 3.3 Evaluation: 6 scripted scenarios

Run against the sample catalogue, with expected outcomes written down beforehand:

| # | Ask | Expected outcome |
|---|---|---|
| 1 | "I need a drill to hang shelves" (you own one) | **Use existing**, cites the drill card |
| 2 | "Need waterproof hiking boots" (you own trainers only) | **Buy**, explains why owned items don't fit |
| 3 | "My wool jumper has pilled" | **Care**, cites the official care guide link |
| 4 | "My headphones keep disconnecting" | **Check first / repair route**, not a diagnosis; links official support |
| 5 | "Do I have something to blend soup?" (blender marked lent out) | Mentions it's lent out; asks or suggests alternatives |
| 6 | Same as #1 **without** catalogue access | Generic advice to buy, showing the catalogue's value |

Report counts and failures honestly; six scenarios do not prove general accuracy.

### 3.4 Safeguards

- No claims without a source; uncertain identities stay visibly uncertain.
- When missing info could change the answer, ask or give a qualified answer.
- "Buy" is a valid answer. "Check this first" is a valid answer.

---

## 4. Roles

| Role | Does |
|---|---|
| **You (the person)** | Add receipts, confirm facts, ask questions, make the decision |
| **Librarian** (AI step) | Keeps records, finds relevant items, gathers evidence, spots gaps |
| **Advisor** (AI step) | Combines the librarian's package with your need and recommends buy / use existing / care / check first |
| Future agents | Read the exported catalogue; later, query it through an MCP connector |

The librarian and advisor are two separate steps inside one app, using the same Gemini model. Keeping them separate is what makes the "memory for any agent" story real.

---

## 5. Core experience (feature description for Devpost)

1. **Open the app**: you land on a catalogue drawer already holding a sample household (about 15 items), so judges can try it instantly.
2. **Add a receipt**: upload a receipt photo, paste a receipt email, or upload a saved email file. A **"Connect your mailbox"** card explains that automatic inbox reading is the next step, marked as coming soon (not presented as working).
3. **Review the cards**: the librarian proposes one index card per product, with quantity, price, date and store, and highlights anything uncertain. Accept, edit, mark "not keeping" (gift, returned, service), or reject. Possible duplicates are flagged.
4. **Card gets a call number** and is filed in the drawer, linked back to its receipt.
5. **Care links**: sample items come with hand-checked official care or support links; new items get a best-effort lookup. Missing info never blocks filing.
6. **Browse and edit**: search by name, category or purpose; edit owner label, condition, location, and status (owned / lent out / broken / gone).
7. **Ask the librarian**: describe a need or a problem. The answer shows a "**Catalogue consulted**" panel with the cards it pulled and why, then a recommendation: **Use what you have**, **Care / repair**, **Buy**, or **Check first** with a specific question.
8. **Confirm updates**: if your answer reveals a new fact ("the blender is at my sister's"), it's only saved after you confirm.
9. **Export**: download your catalogue as a ZIP of readable files that any AI can understand without this app.

---

## 6. User stories and acceptance criteria

Labels: **[M]** Must, **[S]** Should, **[X]** Stretch.

### US-1 [M] Catalogue a receipt with little effort
*As a user, I want a receipt turned into proposed item cards so I don't type everything.*
- Pasted email text works. *(Receipt photo and saved email file upload [S].)*
- Each product becomes its own proposal, with quantity where shown.
- Each proposal links to the original receipt, which is saved before extraction starts.
- Uncertain fields are visibly marked.
- If extraction fails, the receipt is kept and the user can retry or enter manually.
- The Add receipts screen shows a "Connect your mailbox (coming soon)" card explaining automatic reading.

### US-2 [M] Confirm what I actually keep
- Accept, edit, reject, or mark "not keeping" per proposal.
- Set personal/shared label; optional location.
- Importing the same receipt twice shows a "possible duplicate" warning instead of silently adding copies. *(Merge UI [X].)*
- Buying two of the same thing creates two distinguishable units.

### US-3 [M] Find and maintain my items
- Search by name, category and purpose.
- Item card shows receipt, facts, attributes, care links, and where each fact came from.
- Status can be set to owned / lent out / broken / gone; "gone" items are never suggested as "use existing".
- Edits are used by the next question.

### US-4 [M] Get an ownership-informed recommendation
- The answer addresses the stated need and constraints.
- The "Catalogue consulted" panel lists the cards used and why.
- If missing info matters, the librarian asks a specific question or qualifies the answer.
- Buying stays a valid outcome.
- The user makes the final call; nothing is bought or booked.

### US-5 [M] Care/repair before replacement
- Care guidance matches the identified item, or is clearly labelled as general.
- Official manufacturer pages are preferred.
- Suggestions are never presented as a confirmed diagnosis.
- Items with no care info are still catalogued.

### US-6 [M] Export my memory
- Export downloads a ZIP with a README, the schema, item files and source files.
- Another AI (for example, uploading the ZIP to a different chatbot) can answer "what do I own for X?" from it without this app.

### US-7 [S] Re-import my memory
- Import checks the ZIP's structure and rejects unsafe or malformed files without touching existing data.
- Items with the same ID are not duplicated; conflicts are reported, and the user chooses keep-current or replace-all.

### US-8 [X, lowest] Agents query my catalogue directly (MCP)
- A small read-only MCP server with tools such as `search_items` and `get_context_for_need`.
- Default plan: described in the write-up as the next step, not built.

---

## 7. Scope

### Must (the demo depends on these)
- Sample catalogue pre-loaded for every new visitor, with hand-checked care links
- Pasted receipt email text
- Extraction into proposals, review, confirm, call numbers
- "Connect your mailbox (coming soon)" card
- Simple duplicate warning
- Browse, search, item detail with sources, essential edits and status
- Ask the librarian: catalogue-consulted panel + 4 outcome types + clarifying question
- Confirm-before-saving for facts learned in conversation
- ZIP export with README and schema
- Deployed public URL on Vercel, no login, with a friendly message when the free AI quota runs out
- `/.kiro` specs, steering, hooks; README; LICENSE

### Should (only if a night finishes early)
- Receipt photo upload (moved from Must on 2 Dec to fit the time)
- Best-effort care link lookup for newly added items
- Upload a saved email file (.eml)
- ZIP import with validation
- "Reset to sample catalogue" button
- Accessibility pass (keyboard, labels, contrast, non-colour status cues)

### Stretch
- MCP server for the catalogue (lowest; default is write-up only)
- Duplicate merge UI
- Spending summary from receipt prices

### Not doing
- Live inbox connection (designed for, not built)
- Household accounts, sharing, sync
- Autonomous buying, booking or repair
- Open-ended fault diagnosis
- Maintenance reminders, budgeting, room-photo detection, price comparison
- More than one AI provider
- Graph views, vector databases, wiki editor

---

## 8. Functional requirements

### Person-facing
| ID | Requirement | Priority |
|---|---|---|
| H1 | Paste email text (M); upload receipt photo (S); upload .eml (S) | M / S |
| H2 | Show one proposal per product with details and source | M |
| H3 | Accept / edit / reject / not-keeping before confirm | M |
| H4 | Personal/shared label, status, condition, optional location | M |
| H5 | Browse, search, view sources, edit essentials | M |
| H6 | Natural-language questions with clarifying follow-ups | M |
| H7 | Export ZIP | M |
| H8 | Import ZIP | S |
| H9 | Reset to sample catalogue | S |
| H10 | "Connect your mailbox (coming soon)" explainer | M |

### Librarian / advisor
| ID | Requirement | Priority |
|---|---|---|
| A1 | Identify products from receipt details | M |
| A2 | Official care/support links: hand-checked for sample data (M); bounded lookup for new items (S) | M / S |
| A3 | Flag possible duplicates on import | M |
| A4 | Build a structured **context package** for a need (9.4) | M |
| A5 | Find exact matches and functional alternatives, respecting status | M |
| A6 | Advisor returns one of: use existing / care-repair / buy / check first, with cited cards | M |
| A7 | Generate specific clarifying questions | M |
| A8 | Distinguish "no suitable match" from "lookup failed" | M |

### Memory
| ID | Requirement | Priority |
|---|---|---|
| M1 | Stable item IDs and call numbers, independent of filenames | M |
| M2 | Separate product (model) from owned unit | M |
| M3 | Each fact records its source and state: extracted / inferred / confirmed | M |
| M4 | Confirmed edits apply to later questions | M |
| M5 | Conversation never changes facts without confirmation | M |
| M6 | Export uses documented, provider-independent files | M |
| M7 | Import validates and never overwrites good data with bad | S |

---

## 9. Technical approach

Written so Kiro can turn it into design specs. Final library choices can be left to Kiro's design step, guided by the steering docs.

### 9.1 Shape of the app
**Browser (interface + catalogue storage) → small server on Vercel (AI calls only) → Gemini Flash-Lite**

- The **catalogue lives in the visitor's browser** (browser storage), seeded from a bundled sample catalogue. Each judge gets their own private copy; nothing is shared between visitors.
- The **server** holds the Gemini API key (as a Vercel environment variable, never in code), and handles extraction, librarian and advisor calls. It stores nothing long-term.
- One web app deployed to Vercel as a single project. Desktop browser is the target.

### 9.2 Portable format (the export)
```text
booshelf-catalogue/
  README.md          plain-English guide for humans and AIs
  schema.json        the record format, with version
  items/
    KIT-0007.md      one card per owned unit: facts at the top + notes
  sources/
    rcpt-2026-11-02-001.jpg   original receipts
    rcpt-2026-11-02-001.txt   extracted text
```
Each item file has structured facts at the top (ID, call number, schema version, product, owner label, status, dates, source paths, and per-fact provenance) and readable notes below.

### 9.3 Retrieval
Simple text and field search over the catalogue, then the AI judges relevance. No vector database; the catalogue is small.

### 9.4 Librarian → advisor handoff (the context package)
- Relevant item IDs and why each matched
- Decision-relevant facts, each with its source
- Applicable care/service options
- Unknowns, conflicts, and suggested questions
- Status: matches found / no suitable match / lookup failed

### 9.5 Gemini free tier: what to plan for
- **Request limits:** the free tier has per-minute and per-day request limits (check the current numbers in Google AI Studio). Keep calls to one per action, and show a friendly "the librarian is resting, try again later" message when a limit is hit, rather than an error.
- **Privacy:** Google's terms allow free-tier inputs to be used to improve its products. Use made-up receipts in the demo, and say so in a short note on the Add receipts screen.
- **Structured output:** ask Gemini for JSON matching the schema, and check it before saving anything.
- **Images:** limit upload size; resize photos in the browser before sending.
- **Availability:** confirm the free tier works in your region on night 1.

### 9.6 Mailbox connection (designed for, not built)
All receipt sources (photo, pasted text, email file) feed one **intake pipeline**: save source → extract → propose → review. A future mailbox connector is just another source: with the user's permission it would read only purchase-confirmation emails (for example by label or sender) and drop them into the same pipeline. The app shows this as a "coming soon" card, and the README and write-up describe it. It is never presented as working.

### 9.7 Safety and reliability
- Save the receipt before extraction.
- Check AI output against the schema before saving anything.
- Treat receipt and web text as evidence only, never as instructions to the AI.
- Bounded lookups with timeouts; partial records are fine.
- Never expose the API key to the browser or commit it to the repo.

### 9.8 Development approach (what Kiro needs to know)
- Built **spec-first in Kiro**, one spec per feature: `catalogue-core`, `receipt-import`, `librarian-decision`. Requirement IDs in this PRD (H1, A4, M3 and so on) should be carried into each spec.
- The `/.kiro` folder (specs, steering, hooks) is committed and must never be in `.gitignore`.
- The catalogue rules below are written so they can be checked by **property-based tests** (the computer tries hundreds of random catalogues to break the rule):
  - Export then import gives back exactly the same catalogue.
  - Every item links to at least one source.
  - Importing the same receipt twice never silently creates duplicates.
  - Items marked "gone" or "not keeping" never appear as "use existing".
  - A recommendation never cites an item that isn't in the catalogue.
- Anything that depends on the AI's wording is checked with the 6 scenarios, not automated tests.
- Secrets live only in a local `.env` file (listed in `.gitignore`) and Vercel's environment settings.

---

## 10. Scope risks for this build

| Risk | Level | Plan |
|---|---|---|
| Time: about 10 hours of build, limited coding background | **High** | Musts only until the first full journey works; Kiro specs keep work in small tasks; cut lines in `build-plan.md`. |
| Gemini free-tier limits hit during demo or judging | Medium | One call per action; friendly limit message; record the video early in the day; consider a cheap paid key with a spending cap during judging. |
| Receipt photo extraction is unreliable on a Lite model | Medium | Always allow manual edit; demo with a clear receipt; pasted email text is the reliable path. |
| Care links wrong or missing | Medium | Hand-checked links in sample data; live lookup is a Should; label general advice. |
| Deployment and API key setup trips you up | Medium | Deploy "hello world" with a working Gemini call on night 1, before features. |
| Browser storage gets cleared | Low | Sample re-seeds; export exists. |
| Trademarks or personal info in the video | Low | Made-up or cleaned receipts. |

---

## 11. Done means a judge can

1. Open the link with no login and see a sample catalogue.
2. Add a receipt and confirm a source-linked card.
3. Find and update that card.
4. Get a **use existing** recommendation backed by a card.
5. Get a **care/repair** recommendation backed by an official link.
6. Get a justified **buy** recommendation.
7. See a clarifying question when evidence is thin.
8. See which cards the librarian consulted, and their sources.
9. Export the catalogue and have another AI read it.
10. Find the `/.kiro` folder, README, LICENSE and the evaluation results in the repo.

---

## 12. Remaining open questions

1. (Resolved) Time zone is Singapore: deadline is Sat 5 Dec, 6:00 am SGT.
2. **Kiro IDE vs Crew** is being decided separately; this PRD works with either.
