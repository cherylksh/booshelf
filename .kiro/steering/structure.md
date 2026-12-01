---
inclusion: always
---
<!------------------------------------------------------------------------------------
   Add rules to this file or a short description and have Kiro refine them for you.
   
   Learn about inclusion modes: https://kiro.dev/docs/steering/#inclusion-modes
-------------------------------------------------------------------------------------> 
Project structure
app/                     pages and layouts (Next.js App Router)
  page.tsx               the card drawer (catalogue)
  add/                   add receipts + review proposals
  ask/                   ask the librarian
  item/[id]/             item detail
  api/
    extract/route.ts     receipt -> proposals (Gemini)
    librarian/route.ts   need -> context package -> recommendation (Gemini)
components/              shared UI (IndexCard, CardDrawer, CallNumber, ...)
lib/
  catalogue/             item schema, storage (IndexedDB), search, call numbers, export/import
  ai/                    Gemini client, prompts, response schemas
data/sample-catalogue/   the bundled sample items (~15) with hand-checked care links
docs/                    PRD, evaluation results, screenshots
tests/                   Vitest unit and property-based tests
BUILD_LOG.md             one line per change, written by a hook
Conventions
Item IDs are stable and separate from call numbers and file names.
Call numbers are a 3-letter category code plus a 4-digit number, e.g. KIT-0007.
Keep the catalogue logic in lib/catalogue/ free of React so it can be tested directly.
File and folder names in kebab-case; React components in PascalCase.