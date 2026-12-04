/**
 * Feature: receipt-import, Property 16: Quantity N produces exactly N Item_Units
 * sharing one Product with distinct identities
 *
 * **Validates: Requirements 7.1, 7.2, 7.3**
 */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addItemFromExtraction, addSiblingUnit, saveSource } from "../../src/lib/catalogue/rules";
import type { Catalogue, Status } from "../../src/lib/catalogue/types";
import { expandProposalToInputs } from "../../src/lib/receipt-import/quantity";
import { arbProposal } from "./arbitraries";

const arbStatus: fc.Arbitrary<Status> = fc.constantFrom<Status>("owned", "gone");

const emptyCatalogue = (): Catalogue => ({ items: [], products: {}, sources: {} });

describe("Property 16: quantity expansion", () => {
  it("expands to N inputs with identical product fields", () => {
    fc.assert(
      fc.property(arbProposal(), arbStatus, (proposal, status) => {
        const n = proposal.quantity.value;
        const inputs = expandProposalToInputs(proposal, status);

        expect(inputs).toHaveLength(n);
        // distinct objects, ready to be filed as distinct units
        expect(new Set(inputs).size).toBe(n);
        for (const input of inputs) {
          expect(input.name).toBe(inputs[0].name);
          expect(input.category).toBe(inputs[0].category);
          expect(input.status).toBe(status);
          expect(input).toEqual(inputs[0]);
        }
      }),
      { numRuns: 100 },
    );
  });

  it("filing N inputs via addItemFromExtraction + addSiblingUnit yields N units, one Product, distinct ids and call numbers", () => {
    fc.assert(
      fc.property(arbProposal(), arbStatus, (proposal, status) => {
        const n = proposal.quantity.value;
        const inputs = expandProposalToInputs(proposal, status);

        const { next: withSource, source } = saveSource(emptyCatalogue(), "receipt text");
        let cat = addItemFromExtraction(withSource, inputs[0], source.sourceId);
        const productId = cat.items[0].productId;
        for (const { name: _n, category: _c, ...rest } of inputs.slice(1)) {
          cat = addSiblingUnit(cat, productId, rest, source.sourceId);
        }

        expect(cat.items).toHaveLength(n);
        expect(Object.keys(cat.products)).toHaveLength(1);
        expect(new Set(cat.items.map((i) => i.productId))).toEqual(new Set([productId]));
        expect(new Set(cat.items.map((i) => i.itemId)).size).toBe(n);
        expect(new Set(cat.items.map((i) => i.callNumber)).size).toBe(n);
        for (const item of cat.items) {
          expect(item.status.value).toBe(status);
          expect(item.sourceIds).toContain(source.sourceId);
        }
      }),
      { numRuns: 100 },
    );
  });
});
