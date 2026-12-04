/**
 * Feature: receipt-import
 * Property 19: Cancelling a duplicate import is a true no-op
 * Property 20: "Import anyway" always proceeds as a normal, non-duplicate submission
 *
 * **Validates: Requirements 8.4, 8.5, 8.6**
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
import { arbCatalogue, arbProposal, arbReceiptText, MAX_RECEIPT_LENGTH } from "./arbitraries";

const RUNS = { numRuns: 100 };

/** Whitespace/case variants that normalize to the same fingerprint. */
const arbVariant = (text: string): fc.Arbitrary<string> =>
  fc
    .tuple(fc.constantFrom("", " ", "\n", "\t "), fc.constantFrom("", " ", "\n"), fc.boolean())
    .map(([pre, post, upper]) => {
      const body = upper ? text.toUpperCase() : text;
      return (pre + body + post).slice(0, MAX_RECEIPT_LENGTH);
    })
    .filter((v) => v.trim() !== "");

/** A catalogue that already holds `text` as a receipt Source, plus a re-submission of it. */
const arbDuplicateScenario = fc
  .tuple(arbCatalogue(), arbReceiptText)
  .chain(([cat, text]) => {
    const { next } = saveSource(cat, text);
    return arbVariant(text).map((resubmitted) => ({ catalogue: next, resubmitted }));
  });

function submitDuplicate(catalogue: Catalogue, text: string): ReceiptImportState {
  return reduceReceiptImport(initialReceiptImportState, {
    type: "submit",
    text,
    existingSources: Object.values(catalogue.sources),
  });
}

describe("Property 19: cancelling a duplicate import is a true no-op", () => {
  it("returns to idle and leaves the catalogue deep-equal", () => {
    fc.assert(
      fc.property(arbDuplicateScenario, ({ catalogue, resubmitted }) => {
        const snapshot = structuredClone(catalogue);

        const warned = submitDuplicate(catalogue, resubmitted);
        expect(warned.stage).toBe("duplicate-warning");

        const after = reduceReceiptImport(warned, { type: "cancel-duplicate" });

        expect(after).toEqual(initialReceiptImportState);
        expect(after.source).toBeUndefined();
        expect(after.proposals).toEqual([]);
        // No new Receipt_Source and no new Item_Unit.
        expect(catalogue).toEqual(snapshot);
        expect(Object.keys(catalogue.sources)).toHaveLength(Object.keys(snapshot.sources).length);
        expect(catalogue.items).toHaveLength(snapshot.items.length);
      }),
      RUNS,
    );
  });
});

describe("Property 20: Import anyway behaves as a normal submission", () => {
  it("matches the non-duplicate pipeline at every step", () => {
    fc.assert(
      fc.property(
        arbDuplicateScenario,
        fc.array(arbProposal(), { minLength: 1, maxLength: 5 }),
        ({ catalogue, resubmitted }, proposals) => {
          // Normal path: same text, no duplicate in the catalogue.
          const normalSaving = reduceReceiptImport(initialReceiptImportState, {
            type: "submit",
            text: resubmitted,
            existingSources: [],
          });
          expect(normalSaving.stage).toBe("saving");

          // Duplicate path: warning, then "Import anyway".
          const warned = submitDuplicate(catalogue, resubmitted);
          expect(warned.stage).toBe("duplicate-warning");
          const anyway = reduceReceiptImport(warned, { type: "confirm-duplicate-import" });
          expect(anyway).toEqual(normalSaving);

          // A new Receipt_Source is saved alongside the existing one.
          const before = Object.keys(catalogue.sources).length;
          const { next, source } = saveSource(catalogue, anyway.pendingText as string);
          expect(Object.keys(next.sources)).toHaveLength(before + 1);
          expect(next.items).toEqual(catalogue.items);

          // Extraction is attempted and Proposals are produced, identically.
          const normalExtracting = reduceReceiptImport(normalSaving, { type: "source-saved", source });
          const anywayExtracting = reduceReceiptImport(anyway, { type: "source-saved", source });
          expect(anywayExtracting.stage).toBe("extracting");
          expect(anywayExtracting).toEqual(normalExtracting);

          const result = { result: { proposals } };
          const normalDone = reduceReceiptImport(normalExtracting, { type: "extraction-result", ...result });
          const anywayDone = reduceReceiptImport(anywayExtracting, { type: "extraction-result", ...result });
          expect(anywayDone.stage).toBe("reviewing");
          expect(anywayDone).toEqual(normalDone);
          expect(anywayDone.duplicateOf).toBeUndefined();
        },
      ),
      RUNS,
    );
  });

  it("does not remember the bypass: a later identical submission warns again", () => {
    fc.assert(
      fc.property(arbDuplicateScenario, ({ catalogue, resubmitted }) => {
        const anyway = reduceReceiptImport(submitDuplicate(catalogue, resubmitted), {
          type: "confirm-duplicate-import",
        });
        const { next, source } = saveSource(catalogue, anyway.pendingText as string);
        const extracting = reduceReceiptImport(anyway, { type: "source-saved", source });
        const failed = reduceReceiptImport(extracting, { type: "extraction-result", result: { failure: "network" } });
        const again = reduceReceiptImport(
          { ...failed, stage: "idle" },
          { type: "submit", text: resubmitted, existingSources: Object.values(next.sources) },
        );
        expect(again.stage).toBe("duplicate-warning");
      }),
      RUNS,
    );
  });
});
