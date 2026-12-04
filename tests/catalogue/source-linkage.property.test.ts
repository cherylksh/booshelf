/**
 * Feature: catalogue-core, Property 13: Every item always has at least one valid source reference
 *
 * **Validates: Requirements 3.1, 3.5, 11.2**
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addItemFromExtraction, addManualItem, removeSource } from "../../src/lib/catalogue/rules";
import type { Catalogue, ExtractionInput, ManualItemInput } from "../../src/lib/catalogue/types";
import { arbCatalogue, arbExtractionInput, arbManualItemInput } from "./arbitraries";

type Op =
  | { kind: "manual"; input: ManualItemInput }
  | { kind: "extraction"; input: ExtractionInput; sourcePick: number }
  | { kind: "remove"; sourcePick: number };

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  // Drop the random sourceId (it would not exist); the synthetic manual-entry source is used.
  arbManualItemInput.map((input): Op => {
    const { sourceId: _ignored, ...rest } = input;
    return { kind: "manual", input: rest };
  }),
  fc
    .record({ input: arbExtractionInput, sourcePick: fc.nat() })
    .map(({ input, sourcePick }): Op => ({ kind: "extraction", input, sourcePick })),
  fc.nat().map((sourcePick): Op => ({ kind: "remove", sourcePick })),
);

function apply(cat: Catalogue, op: Op): Catalogue {
  const ids = Object.keys(cat.sources);
  switch (op.kind) {
    case "manual":
      return addManualItem(cat, op.input);
    case "extraction":
      // Extraction needs an existing source; none may remain after removals.
      if (ids.length === 0) return cat;
      return addItemFromExtraction(cat, op.input, ids[op.sourcePick % ids.length]);
    case "remove": {
      if (ids.length === 0) return cat;
      const id = ids[op.sourcePick % ids.length];
      const referenced = cat.items.some((i) => i.sourceIds.includes(id));
      const next = removeSource(cat, id);
      // Refusal leaves the catalogue unchanged.
      if (referenced) expect(next).toBe(cat);
      return next;
    }
  }
}

function expectLinked(cat: Catalogue) {
  for (const item of cat.items) {
    expect(item.sourceIds.length).toBeGreaterThanOrEqual(1);
    for (const id of item.sourceIds) expect(Object.hasOwn(cat.sources, id)).toBe(true);
  }
}

describe("Property 13: every item always has at least one valid source reference", () => {
  it("holds after any sequence of addManualItem / addItemFromExtraction / removeSource", () => {
    fc.assert(
      fc.property(arbCatalogue({ max: 20 }), fc.array(arbOp, { minLength: 1, maxLength: 20 }), (start, ops) => {
        let cat = start;
        expectLinked(cat);
        for (const op of ops) {
          cat = apply(cat, op);
          expectLinked(cat);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("holds from an empty catalogue", () => {
    fc.assert(
      fc.property(arbCatalogue({ min: 0, max: 0 }), fc.array(arbOp, { minLength: 1, maxLength: 30 }), (start, ops) => {
        let cat = start;
        for (const op of ops) cat = apply(cat, op);
        expectLinked(cat);
      }),
      { numRuns: 100 },
    );
  });
});
