/**
 * Feature: catalogue-core, Property 9: Candidate lists never include "gone" items, and include every other item
 *
 * **Validates: Requirements 5.3**
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { getCandidateItems } from "../../src/lib/catalogue/rules";
import { arbCatalogue } from "./arbitraries";

describe('Property 9: Candidate lists never include "gone" items, and include every other item', () => {
  it("returns exactly the items whose status is not gone", () => {
    fc.assert(
      fc.property(arbCatalogue({ max: 100 }), (cat) => {
        const candidates = getCandidateItems(cat);

        // No gone items.
        expect(candidates.every((i) => i.status.value !== "gone")).toBe(true);

        // Every non-gone item is present, in original order, with nothing extra.
        const expected = cat.items.filter((i) => i.status.value !== "gone");
        expect(candidates.map((i) => i.itemId)).toEqual(expected.map((i) => i.itemId));
        expect(candidates.length).toBe(
          cat.items.length - cat.items.filter((i) => i.status.value === "gone").length,
        );
      }),
      { numRuns: 100 },
    );
  });
});
