import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { exportZip } from "../../src/lib/catalogue/export";
import { importZip } from "../../src/lib/catalogue/import";
import { arbCatalogue } from "./arbitraries";

describe("export/import round trip", () => {
  // Feature: catalogue-core, Property 20: Export → import round trip is lossless
  // **Validates: Requirements 10.10, 11.1**
  it("importZip(exportZip(C)) preserves items, facts, sourceIds and source ids", async () => {
    await fc.assert(
      fc.asyncProperty(arbCatalogue(), async (catalogue) => {
        const result = await importZip(await exportZip(catalogue));

        expect(result.items.length).toBe(catalogue.items.length);
        for (const item of catalogue.items) {
          const match = result.items.find((i) => i.itemId === item.itemId);
          expect(match).toBeDefined();
          expect(match!.callNumber).toBe(item.callNumber);
          expect(match!.ownerLabel).toEqual(item.ownerLabel);
          expect(match!.status).toEqual(item.status);
          expect(match!.condition).toEqual(item.condition);
          expect(match!.location).toEqual(item.location);
          expect(match!.sourceIds).toEqual(item.sourceIds);
        }
        expect(Object.keys(result.sources).sort()).toEqual(Object.keys(catalogue.sources).sort());
      }),
      { numRuns: 100 },
    );
  }, 120_000);
});
