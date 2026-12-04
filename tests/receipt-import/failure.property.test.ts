/**
 * Feature: receipt-import, Property 3: A saved Receipt_Source survives every failure path
 * Feature: receipt-import, Property 21: Retrying after failure never creates a second Receipt_Source
 *
 * The reducer is pure; the catalogue is only touched by `saveSource` (as the hook does).
 * The Extraction_Service is stubbed by generated failure outcomes.
 *
 * **Validates: Requirements 2.4, 9.1, 9.4**
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { saveSource } from "../../src/lib/catalogue/rules";
import type { Catalogue } from "../../src/lib/catalogue/types";
import {
  initialReceiptImportState,
  reduceReceiptImport,
  type ReceiptImportState,
} from "../../src/lib/receipt-import/pipeline";
import type { ExtractionFailureReason } from "../../src/lib/receipt-import/proposal";
import { arbCatalogue, arbFailureReason, arbReceiptText } from "./arbitraries";

/** A failed extraction: either a reason, or an "empty success" that maps to no-products. */
const arbOutcome: fc.Arbitrary<
  { failure: ExtractionFailureReason } | { proposals: [] }
> = fc.oneof(
  arbFailureReason.map((failure) => ({ failure })),
  fc.constant({ proposals: [] as [] }),
);

/** Runs submit -> save -> extraction failure, returning the catalogue and failed state. */
function submitAndFail(cat: Catalogue, text: string, outcome: Parameters<typeof reduceReceiptImport>[1] & { type: "extraction-result" }) {
  let state: ReceiptImportState = reduceReceiptImport(initialReceiptImportState, {
    type: "submit",
    text,
    existingSources: Object.values(cat.sources),
  });
  expect(state.stage).toBe("saving");
  const saved = saveSource(cat, state.pendingText!);
  state = reduceReceiptImport(state, { type: "source-saved", source: saved.source });
  expect(state.stage).toBe("extracting");
  state = reduceReceiptImport(state, outcome);
  return { cat: saved.next, state, source: saved.source };
}

const failureEvent = (o: { failure: ExtractionFailureReason } | { proposals: [] }) =>
  ({ type: "extraction-result", result: o }) as const;

describe("Property 3: a saved Receipt_Source survives every failure path", () => {
  it("keeps the Source unchanged and creates no Item_Unit or Product on failure", () => {
    fc.assert(
      fc.property(arbCatalogue({ max: 10 }), arbReceiptText, arbOutcome, (base, text, outcome) => {
        fc.pre(!Object.values(base.sources).some((s) => s.type === "receipt"));
        const { cat, state, source } = submitAndFail(base, text, failureEvent(outcome));

        expect(state.stage).toBe("failed");
        expect(state.proposals).toHaveLength(0);
        expect(state.source).toEqual(source);

        // Source persists unchanged in the catalogue
        expect(cat.sources[source.sourceId]).toEqual(source);
        expect(source.type).toBe("receipt");
        expect(source.text).toBe(text);

        // Nothing else created
        expect(cat.items).toEqual(base.items);
        expect(cat.products).toEqual(base.products);
        expect(Object.keys(cat.sources)).toHaveLength(Object.keys(base.sources).length + 1);
      }),
      { numRuns: 100 },
    );
  });
});

describe("Property 21: retrying after failure never creates a second Receipt_Source", () => {
  it("reuses the same Source across repeated failure/retry cycles", () => {
    fc.assert(
      fc.property(
        arbCatalogue({ max: 10 }),
        arbReceiptText,
        fc.array(arbOutcome, { minLength: 1, maxLength: 6 }),
        (base, text, outcomes) => {
          fc.pre(!Object.values(base.sources).some((s) => s.type === "receipt"));
          const first = submitAndFail(base, text, failureEvent(outcomes[0]));
          let state = first.state;
          const cat = first.cat;
          const sourceCount = Object.keys(cat.sources).length;

          for (const outcome of outcomes.slice(1)) {
            expect(state.stage).toBe("failed");
            state = reduceReceiptImport(state, { type: "retry" });
            // retry goes straight to extracting: never through "saving"
            expect(state.stage).toBe("extracting");
            expect(state.source).toBe(first.source);
            state = reduceReceiptImport(state, failureEvent(outcome));
          }

          expect(state.stage).toBe("failed");
          expect(state.source).toBe(first.source);
          expect(state.source!.sourceId).toBe(first.source.sourceId);
          // The reducer never asks for another save; the catalogue still has exactly one new Source
          expect(Object.keys(cat.sources)).toHaveLength(sourceCount);
          expect(cat.items).toEqual(base.items);
          expect(cat.products).toEqual(base.products);
        },
      ),
      { numRuns: 100 },
    );
  });
});
