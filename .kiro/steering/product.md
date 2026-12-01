---
inclusion: always
---
<!------------------------------------------------------------------------------------
   Add rules to this file or a short description and have Kiro refine them for you.
   
   Learn about inclusion modes: https://kiro.dev/docs/steering/#inclusion-modes
-------------------------------------------------------------------------------------> 
Product: Booshelf
Booshelf is the library card catalogue, resurrected as an AI librarian for the things a person owns. It helps people (and their AI agents) decide whether to use something they already own, care for / repair it, buy something new, or check first. Built for the Kiroween 2026 hackathon, Resurrection category. Full requirements: #[[file:docs/booshelf-prd.md]]

Users
One person's catalogue. Each item is labelled personal or shared. No accounts, no login, no multi-user features.

Core flow
Visitor lands on a card drawer pre-loaded with a sample catalogue.
Adds a receipt (photo or pasted email text). The librarian proposes one card per product.
Visitor reviews, confirms, and the card is filed with a call number (e.g. KIT-0007).
Visitor asks the librarian a need or a problem. The answer shows which cards were consulted and recommends one of four outcomes.
Visitor can export the whole catalogue as a ZIP of readable files.
Scope
Build only the Musts in PRD section 7 unless told otherwise. Out of scope: live inbox connection (show a "coming soon" card only), accounts, sharing, buying or booking anything, fault diagnosis, budgeting, vector databases. If an idea is out of scope, suggest adding it to LATER.md instead of building it.

Principles
Every fact about an item has a source (a receipt or an official link) and a state: extracted, inferred or confirmed.
Nothing said in chat changes a stored fact until the user confirms.
Unknown is shown as unknown, never guessed.