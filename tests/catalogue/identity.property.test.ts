/**
 * Feature: catalogue-core, Property 1: Identity is preserved under any sequence of edits
 *
 * **Validates: Requirements 1.1, 1.2, 1.4**
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { applyConfirmedEdit } from "../../src/lib/catalogue/rules";
import type { EditableField } from "../../src/lib/catalogue/types";
import { arbCatalogue, arbOwnerLabel, arbStatus, arbText } from "./arbitraries";

interface Edit {
  itemPick: number;
  field: EditableField;
  value: string;
}

const arbEdit: fc.Arbitrary<Edit> = fc.oneof(
  fc.record({ itemPick: fc.nat(), field: fc.constant<EditableField>("ownerLabel"), value: arbOwnerLabel }),
  fc.record({ itemPick: fc.nat(), field: fc.constant<EditableField>("status"), value: arbStatus }),
  fc.record({ itemPick: fc.nat(), field: fc.constant<EditableField>("condition"), value: arbText }),
  fc.record({ itemPick: fc.nat(), field: fc.constant<EditableField>("location"), value: arbText }),
);

describe("Property 1: Identity is preserved under any sequence of edits", () => {
  it("itemId and callNumber of every item are unchanged after any sequence of confirmed edits", () => {
    fc.assert(
      fc.property(
        arbCatalogue({ min: 1, max: 20 }),
        fc.array(arbEdit, { minLength: 1, maxLength: 25 }),
        (start, edits) => {
          let cat = start;
          for (const e of edits) {
            const target = cat.items[e.itemPick % cat.items.length];
            cat = applyConfirmedEdit(cat, target.itemId, e.field, e.value);
          }
          expect(cat.items.map((i) => i.itemId)).toEqual(start.items.map((i) => i.itemId));
          expect(cat.items.map((i) => i.callNumber)).toEqual(start.items.map((i) => i.callNumber));
        },
      ),
      { numRuns: 100 },
    );
  });
});
