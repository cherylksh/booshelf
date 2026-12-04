# Sample catalogue

Made-up items for trying the librarian by hand. Every Item_Unit has `confirmed` Provenance and its own placeholder receipt in `sources.json`, with Source_ID `sample-receipt-<call number>` (e.g. `sample-receipt-kit-0001`) and type `sample-data`. Each receipt starts with "*** SAMPLE RECEIPT *** / NOT A REAL PURCHASE". The shop names, prices and receipt numbers are invented. Nothing here is a real receipt.

## Scenarios (Requirement 12)

| # | Scenario | Example Need | Item_Unit | Why it fits |
|---|----------|--------------|-----------|-------------|
| 1 (12.1) | Owned item meets the Need: "Use what you have" | "I need something to cut nails into wood" / "I need a hammer" | `sample-item-claw-hammer` (TOL-0003) | Status `owned`; keyword `hammer`. Other owned options: `sample-item-cast-iron-pan` (KIT-0001), `sample-item-tent` (OUT-0001). |
| 2 (12.2) | Only match is lent out: explanation says it is lent out | "I need a saw" | `sample-item-hand-saw` (TOL-0001) | Status `lent-out`; it is the only saw. |
| 3 (12.3) | Nothing matches: "Buy", nothing suitable found | "I need a paddling pool" / "a ladder" | none | No Item_Unit has a matching name, category or keyword. |
| 4 (12.4) | Broken item with a Care_Link: "Care or repair" | "my blender stopped working" | `sample-item-blender` (KIT-0003) | Status `broken`; Product `prod-blender` has a Care_Link (`https://en.wikipedia.org/wiki/Blender`). |
| 5 (12.5) | Need names no item or situation: "Check first" with one Clarifying_Question | "I need something" | none | Needs no catalogue data. |
| 6 (12.6) | "I gave away my ..." proposes Status `gone`, unchanged until "Confirm" | "I gave away my headphones" | `sample-item-headphones` (ELE-0001) | Status `owned`, so a change to `gone` is a real proposal. Also usable: `sample-item-leather-boots` (CLO-0001). |

`sample-item-wool-jumper` (CLO-0002) is already `gone`. It is not a candidate and is not suitable for scenario 6.
