/**
 * fast-check arbitraries for catalogue-core property tests.
 *
 * Requirements: 7.6 (catalogues up to 500 items), 11.1, 11.2
 * (round-trip and source-linkage invariants over valid catalogues).
 */
import fc from "fast-check";
import {
  EDITABLE_FIELDS,
  ProvenanceSchema,
  StatusSchema,
  OwnerLabelSchema,
  SourceTypeSchema,
  type Catalogue,
  type EditableField,
  type ExtractionInput,
  type Fact,
  type ItemUnit,
  type ManualItemInput,
  type OwnerLabel,
  type Product,
  type Provenance,
  type Source,
  type SourceType,
  type Status,
} from "../../src/lib/catalogue/types";

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

export const MAX_CATALOGUE_SIZE = 500;

export const arbProvenance: fc.Arbitrary<Provenance> = fc.constantFrom(...ProvenanceSchema.options);
export const arbStatus: fc.Arbitrary<Status> = fc.constantFrom(...StatusSchema.options);
export const arbOwnerLabel: fc.Arbitrary<OwnerLabel> = fc.constantFrom(...OwnerLabelSchema.options);
export const arbSourceType: fc.Arbitrary<SourceType> = fc.constantFrom(...SourceTypeSchema.options);
export const arbEditableField: fc.Arbitrary<EditableField> = fc.constantFrom(...EDITABLE_FIELDS);

/** Three uppercase letters, the category part of a Call_Number. */
export const arbCategoryCode: fc.Arbitrary<string> = fc.stringMatching(/^[A-Z]{3}$/);

/**
 * Short, non-empty text made of words of letters and digits separated by single
 * spaces. It has no leading/trailing whitespace, newlines or markup characters,
 * so it survives a Markdown/JSON export round trip unchanged.
 */
export const arbText: fc.Arbitrary<string> = fc.stringMatching(/^[A-Za-z0-9]{1,8}( [A-Za-z0-9]{1,8}){0,3}$/);

/** A small pool of realistic category names so search tests get hits. */
const CATEGORIES = ["Kitchen", "Garden", "Tools", "Electronics", "Bedding", "Clothing", "Toys", "Books"];
export const arbCategory: fc.Arbitrary<string> = fc.oneof(
  { weight: 3, arbitrary: fc.constantFrom(...CATEGORIES) },
  { weight: 1, arbitrary: arbText },
);

export const arbKeyword: fc.Arbitrary<string> = fc.stringMatching(/^[a-z0-9]{1,10}$/);
export const arbKeywords: fc.Arbitrary<string[]> = fc.array(arbKeyword, { maxLength: 5 });

export const arbCareUrl: fc.Arbitrary<string> = fc
  .stringMatching(/^[a-z0-9]{1,12}(\/[a-z0-9]{1,12}){0,2}$/)
  .map((path) => `https://example.com/care/${path}`);

export const arbIsoTimestamp: fc.Arbitrary<string> = fc
  .date({ min: new Date("2015-01-01T00:00:00.000Z"), max: new Date("2035-01-01T00:00:00.000Z"), noInvalidDate: true })
  .map((d) => d.toISOString());

export function arbFact<T>(value: fc.Arbitrary<T>): fc.Arbitrary<Fact<T>> {
  return fc.record({ value, provenance: arbProvenance });
}

// ---------------------------------------------------------------------------
// Entities
// ---------------------------------------------------------------------------

export const arbSource: fc.Arbitrary<Source> = fc
  .record(
    {
      sourceId: fc.uuid(),
      type: arbSourceType,
      text: arbText,
      binaryRef: fc.uuid(),
      createdAt: arbIsoTimestamp,
    },
    { requiredKeys: ["sourceId", "type", "createdAt"] },
  )
  .map((s) => (s.text === undefined && s.binaryRef === undefined ? { ...s, text: "receipt text" } : s));

export const arbProduct: fc.Arbitrary<Product> = fc.record({
  productId: fc.uuid(),
  name: arbFact(arbText),
  category: arbFact(arbCategory),
  careLinks: fc.array(arbFact(arbCareUrl), { maxLength: 3 }),
  keywords: arbFact(arbKeywords),
});

/** Fields of an ItemUnit that do not depend on other entities. */
const arbItemBody = fc.record(
  {
    ownerLabel: arbFact(arbOwnerLabel),
    status: arbFact(arbStatus),
    condition: arbFact(arbText),
    location: arbFact(arbText),
    createdAt: arbIsoTimestamp,
  },
  { requiredKeys: ["ownerLabel", "status", "createdAt"] },
);

/**
 * A standalone ItemUnit. Its `productId` and `sourceIds` are free uuids, so it
 * is not referentially valid on its own; use `arbCatalogue` for that.
 */
export const arbItemUnit: fc.Arbitrary<ItemUnit> = fc
  .record({
    itemId: fc.uuid(),
    category: arbCategoryCode,
    sequence: fc.integer({ min: 1, max: 9999 }),
    productId: fc.uuid(),
    sourceIds: fc.uniqueArray(fc.uuid(), { minLength: 1, maxLength: 3 }),
    body: arbItemBody,
  })
  .map(({ itemId, category, sequence, productId, sourceIds, body }) => ({
    itemId,
    callNumber: formatCallNumber(category, sequence),
    productId,
    sourceIds,
    ...body,
  }));

function formatCallNumber(code: string, sequence: number): string {
  return `${code}-${String(sequence).padStart(4, "0")}`;
}

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------

export interface SizeRange {
  min?: number;
  max?: number;
}

/**
 * A referentially valid Catalogue:
 * - item ids and call numbers are unique,
 * - every item references an existing product,
 * - every item has at least one source id, all present in `sources`.
 *
 * `sizeRange` bounds the number of items (default 0..50, capped at 500).
 */
export function arbCatalogue(sizeRange: SizeRange = {}): fc.Arbitrary<Catalogue> {
  const min = Math.max(0, sizeRange.min ?? 0);
  const max = Math.min(MAX_CATALOGUE_SIZE, sizeRange.max ?? 50);
  if (min > max) {
    throw new RangeError(`arbCatalogue: min (${min}) must not exceed max (${max})`);
  }

  const arbProducts = fc.uniqueArray(arbProduct, {
    minLength: 1,
    maxLength: 12,
    selector: (p) => p.productId,
  });
  const arbSources = fc.uniqueArray(arbSource, {
    minLength: 1,
    maxLength: 6,
    selector: (s) => s.sourceId,
  });

  return fc.integer({ min, max }).chain((n) =>
    fc
      .record({
        products: arbProducts,
        sources: arbSources,
        itemIds: fc.uniqueArray(fc.uuid(), { minLength: n, maxLength: n }),
        codes: fc.array(arbCategoryCode, { minLength: n, maxLength: n }),
        bodies: fc.array(arbItemBody, { minLength: n, maxLength: n }),
        // Index picks, resolved modulo the product/source counts below.
        productPicks: fc.array(fc.nat(), { minLength: n, maxLength: n }),
        sourcePicks: fc.array(fc.array(fc.nat(), { minLength: 1, maxLength: 3 }), {
          minLength: n,
          maxLength: n,
        }),
      })
      .map(({ products, sources, itemIds, codes, bodies, productPicks, sourcePicks }): Catalogue => {
        const items: ItemUnit[] = itemIds.map((itemId, i) => ({
          itemId,
          // The global index makes every call number unique.
          callNumber: formatCallNumber(codes[i], i + 1),
          productId: products[productPicks[i] % products.length].productId,
          sourceIds: [...new Set(sourcePicks[i].map((p) => sources[p % sources.length].sourceId))],
          ...bodies[i],
        }));
        return {
          items,
          products: Object.fromEntries(products.map((p) => [p.productId, p])),
          sources: Object.fromEntries(sources.map((s) => [s.sourceId, s])),
        };
      }),
  );
}

// ---------------------------------------------------------------------------
// Creation inputs
// ---------------------------------------------------------------------------

export const arbManualItemInput: fc.Arbitrary<ManualItemInput> = fc.record(
  {
    name: arbText,
    category: arbCategory,
    careLinks: fc.array(arbCareUrl, { maxLength: 3 }),
    keywords: arbKeywords,
    ownerLabel: arbOwnerLabel,
    status: arbStatus,
    condition: arbText,
    location: arbText,
    // Omitted by default so the synthetic `manual-entry` source path is exercised.
    sourceId: fc.uuid(),
  },
  { requiredKeys: ["name", "category", "ownerLabel"] },
);

const INFERRABLE_FIELDS = [
  "name",
  "category",
  "careLinks",
  "keywords",
  "ownerLabel",
  "status",
  "condition",
  "location",
] as const;

export const arbExtractionInput: fc.Arbitrary<ExtractionInput> = fc.record(
  {
    name: arbText,
    category: arbCategory,
    careLinks: fc.array(arbCareUrl, { maxLength: 3 }),
    keywords: arbKeywords,
    ownerLabel: arbOwnerLabel,
    status: arbStatus,
    condition: arbText,
    location: arbText,
    inferredFields: fc.uniqueArray(fc.constantFrom(...INFERRABLE_FIELDS), { maxLength: INFERRABLE_FIELDS.length }),
  },
  { requiredKeys: ["name", "category", "ownerLabel"] },
);
