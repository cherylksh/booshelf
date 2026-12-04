/**
 * Feature: catalogue-core, Property 3: Item_ID and Call_Number are unique within a catalogue
 *
 * **Validates: Requirements 1.6, 1.7**
 */
import fs from "node:fs";
import path from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addItemFromExtraction, addManualItem } from "../../src/lib/catalogue/rules";
import type { Catalogue, ExtractionInput, ManualItemInput } from "../../src/lib/catalogue/types";
import { arbCatalogue, arbExtractionInput, arbManualItemInput } from "./arbitraries";

function loadSampleCatalogue(): Catalogue {
  const dir = path.resolve(__dirname, "../../data/sample-catalogue");
  const read = (f: string) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
  const items = read("items.json");
  const products = read("products.json");
  const sources = read("sources.json");
  const toRecord = (v: unknown, key: string) =>
    Array.isArray(v) ? Object.fromEntries(v.map((x) => [x[key], x])) : v;
  return {
    items,
    products: toRecord(products, "productId"),
    sources: toRecord(sources, "sourceId"),
  } as Catalogue;
}

type Op =
  | { kind: "manual"; input: ManualItemInput }
  | { kind: "extraction"; input: ExtractionInput; sourcePick: number };

const arbOp: fc.Arbitrary<Op> = fc.oneof(
  // Drop the random sourceId (it would not exist in the catalogue); the
  // synthetic manual-entry source path is used instead.
  arbManualItemInput.map((input): Op => {
    const { sourceId: _ignored, ...rest } = input;
    return { kind: "manual", input: rest };
  }),
  fc
    .record({ input: arbExtractionInput, sourcePick: fc.nat() })
    .map(({ input, sourcePick }): Op => ({ kind: "extraction", input, sourcePick })),
);

function apply(cat: Catalogue, op: Op): Catalogue {
  if (op.kind === "manual") return addManualItem(cat, op.input);
  const ids = Object.keys(cat.sources);
  return addItemFromExtraction(cat, op.input, ids[op.sourcePick % ids.length]);
}

function expectUnique(cat: Catalogue) {
  const itemIds = cat.items.map((i) => i.itemId);
  const callNumbers = cat.items.map((i) => i.callNumber);
  expect(new Set(itemIds).size).toBe(itemIds.length);
  expect(new Set(callNumbers).size).toBe(callNumbers.length);
}

describe("Property 3: Item_ID and Call_Number are unique within a catalogue", () => {
  it("holds after any sequence of creations from any valid catalogue", () => {
    fc.assert(
      fc.property(arbCatalogue({ max: 20 }), fc.array(arbOp, { minLength: 1, maxLength: 15 }), (start, ops) => {
        let cat = start;
        for (const op of ops) {
          cat = apply(cat, op);
          expectUnique(cat);
        }
        expect(cat.items.length).toBe(start.items.length + ops.length);
      }),
      { numRuns: 100 },
    );
  });

  it("holds when starting from an empty catalogue (with one source)", () => {
    fc.assert(
      fc.property(
        arbCatalogue({ min: 0, max: 0 }),
        fc.array(arbOp, { minLength: 1, maxLength: 30 }),
        (start, ops) => {
          let cat = start;
          expect(cat.items).toHaveLength(0);
          for (const op of ops) cat = apply(cat, op);
          expectUnique(cat);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("holds when starting from the sample catalogue", () => {
    const sample = loadSampleCatalogue();
    fc.assert(
      fc.property(fc.array(arbOp, { minLength: 1, maxLength: 20 }), (ops) => {
        let cat = sample;
        for (const op of ops) cat = apply(cat, op);
        expectUnique(cat);
      }),
      { numRuns: 100 },
    );
  });
});
