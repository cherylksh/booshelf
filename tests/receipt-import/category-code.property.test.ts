/**
 * Property 27: Two different categories never share a Call_Number prefix, and
 * existing call numbers never change.
 *
 * **Validates: Requirements 13.9, 13.11, 13.12, 13.14**
 */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { addItemFromExtraction, addManualItem, addSiblingUnit } from "../../src/lib/catalogue/rules";
import type { Catalogue } from "../../src/lib/catalogue/types";
import { arbCatalogue, arbCategoryName, arbOwnerLabel } from "./arbitraries";

const norm = (s: string): string => s.replace(/\s+/g, "").toLowerCase();
const prefixOf = (callNumber: string): string => callNumber.split("-")[0];

/**
 * Make a generated catalogue well-formed with respect to categories: every
 * category (case/whitespace-insensitive) uses one prefix and no prefix is shared
 * by two categories. Call-number sequences stay as generated (already unique).
 */
function wellFormed(cat: Catalogue): Catalogue {
  const byCategory = new Map<string, string>();
  const usedPrefixes = new Set<string>();
  let counter = 0;
  const fresh = (): string => {
    for (;;) {
      const n = counter++;
      const code = String.fromCharCode(65 + (n % 26), 65 + (Math.floor(n / 26) % 26), 65 + Math.floor(n / 676));
      if (!usedPrefixes.has(code)) return code;
    }
  };
  const items = cat.items.map((item) => {
    const key = norm(cat.products[item.productId].category.value);
    let prefix = byCategory.get(key);
    if (prefix === undefined) {
      const original = prefixOf(item.callNumber);
      prefix = usedPrefixes.has(original) ? fresh() : original;
      usedPrefixes.add(prefix);
      byCategory.set(key, prefix);
    }
    return { ...item, callNumber: `${prefix}-${item.callNumber.split("-")[1]}` };
  });
  return { ...cat, items };
}

type Op = { kind: "extraction" | "sibling" | "manual"; category: string; pick: number };

const arbOp: fc.Arbitrary<Op> = fc.record({
  kind: fc.constantFrom("extraction", "sibling", "manual"),
  category: arbCategoryName,
  pick: fc.nat(),
});

function categoryPrefixes(cat: Catalogue): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const item of cat.items) {
    const key = norm(cat.products[item.productId].category.value);
    if (!map.has(key)) map.set(key, new Set());
    map.get(key)!.add(prefixOf(item.callNumber));
  }
  return map;
}

describe("Property 27: category prefix uniqueness and stability", () => {
  it("Kitchen then Kite get different prefixes (deterministic example)", () => {
    const sourceId = "src-1";
    let cat: Catalogue = {
      items: [],
      products: {},
      sources: { [sourceId]: { sourceId, type: "receipt", text: "receipt", createdAt: "2024-01-01T00:00:00.000Z" } },
    };
    cat = addItemFromExtraction(cat, { name: "Pan", category: "Kitchen", ownerLabel: "personal" }, sourceId);
    cat = addItemFromExtraction(cat, { name: "String", category: "Kite", ownerLabel: "personal" }, sourceId);
    cat = addItemFromExtraction(cat, { name: "Pot", category: " kitchen ", ownerLabel: "personal" }, sourceId);
    const [kitchen, kite, kitchenAgain] = cat.items.map((i) => prefixOf(i.callNumber));
    expect(kitchen).toBe("KIT");
    expect(kite).not.toBe(kitchen);
    expect(kitchenAgain).toBe(kitchen);
  });

  it("different categories never share a prefix; refiling reuses it; old call numbers never change", () => {
    fc.assert(
      fc.property(
        arbCatalogue({ max: 20 }).map(wellFormed),
        fc.array(arbOp, { minLength: 1, maxLength: 25 }),
        arbOwnerLabel,
        (start, ops, owner) => {
          let cat = start;
          const sourceId = Object.keys(cat.sources)[0];

          for (const op of ops) {
            const before = cat.items.map((i) => i.callNumber);
            const priorPrefixes = categoryPrefixes(cat);
            let filedCategory = op.category;

            if (op.kind === "sibling") {
              const ids = Object.keys(cat.products);
              const productId = ids[op.pick % ids.length];
              filedCategory = cat.products[productId].category.value;
              cat = addSiblingUnit(cat, productId, { ownerLabel: owner }, sourceId);
            } else if (op.kind === "manual") {
              cat = addManualItem(cat, { name: "Thing", category: op.category, ownerLabel: owner, sourceId });
            } else {
              cat = addItemFromExtraction(cat, { name: "Thing", category: op.category, ownerLabel: owner }, sourceId);
            }

            // Existing call numbers are unchanged, in order.
            expect(cat.items.slice(0, before.length).map((i) => i.callNumber)).toEqual(before);
            expect(cat.items).toHaveLength(before.length + 1);

            // Refiling into an existing category reuses its prefix.
            const added = cat.items[cat.items.length - 1];
            const existing = priorPrefixes.get(norm(filedCategory));
            if (existing !== undefined) {
              expect(existing.size).toBe(1);
              expect(prefixOf(added.callNumber)).toBe([...existing][0]);
            }

            // Each category maps to exactly one prefix; no prefix is shared.
            const now = categoryPrefixes(cat);
            const seen = new Map<string, string>();
            for (const [category, prefixes] of now) {
              expect(prefixes.size).toBe(1);
              const prefix = [...prefixes][0];
              expect(seen.get(prefix), `prefix ${prefix} shared`).toBeUndefined();
              seen.set(prefix, category);
            }
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
