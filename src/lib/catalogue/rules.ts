import { generateItemId, nextCallNumber, resolveCategoryCode } from "./ids";
import { z } from "zod";
import { filterItems } from "./search";
import {
  CatalogueSchema,
  CatalogueValidationError,
  EditableFieldSchema,
  OwnerLabelSchema,
  StatusSchema,
  type Catalogue,
  type EditableField,
  type ExtractionInput,
  type Fact,
  type ItemUnit,
  type ManualItemInput,
  type Product,
  type Provenance,
  type Source,
} from "./types";

// Re-exports so callers have a single entry point for catalogue logic.
export { nextCallNumber, filterItems };

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Validate a candidate catalogue with the zod schemas (shape, enums, call
 * number format, referential integrity) and return it. Throws
 * CatalogueValidationError on failure; callers never see a partial result.
 */
function validated(candidate: Catalogue): Catalogue {
  const result = CatalogueSchema.safeParse(candidate);
  if (!result.success) {
    throw new CatalogueValidationError(
      `Invalid catalogue: ${result.error.issues.map((i) => i.message).join("; ")}`,
      result.error.issues,
      { cause: result.error },
    );
  }
  return candidate;
}

function fact<T>(value: T, provenance: Provenance): Fact<T> {
  return { value, provenance };
}

type NewItemFields = Pick<
  ManualItemInput,
  "name" | "category" | "careLinks" | "keywords" | "ownerLabel" | "status" | "condition" | "location"
>;

type FieldName = NonNullable<ExtractionInput["inferredFields"]>[number];

/** Build the product and item for a new record, using `prov(field)` for provenance. */
function buildRecords(
  cat: Catalogue,
  input: NewItemFields,
  sourceId: string,
  prov: (field: FieldName) => Provenance,
): { product: Product; item: ItemUnit } {
  const productId = generateItemId();
  const product: Product = {
    productId,
    name: fact(input.name, prov("name")),
    category: fact(input.category, prov("category")),
    careLinks: (input.careLinks ?? []).map((url) => fact(url, prov("careLinks"))),
    keywords: fact(input.keywords ?? [], prov("keywords")),
  };

  const item: ItemUnit = {
    itemId: generateItemId(),
    callNumber: nextCallNumber(resolveCategoryCode(cat, input.category), cat),
    productId,
    ownerLabel: fact(input.ownerLabel, prov("ownerLabel")),
    status: fact(input.status ?? "owned", prov("status")),
    sourceIds: [sourceId],
    createdAt: new Date().toISOString(),
  };
  if (input.condition !== undefined) item.condition = fact(input.condition, prov("condition"));
  if (input.location !== undefined) item.location = fact(input.location, prov("location"));

  return { product, item };
}

// ---------------------------------------------------------------------------
// Creation
// ---------------------------------------------------------------------------

/**
 * Add an item entered by hand. All facts are `confirmed`. When no `sourceId`
 * is supplied, a synthetic `manual-entry` Source is created and linked as the
 * item's sole source. The new item is appended to `items`.
 *
 * Requirements: 1.3, 2.4, 3.1, 3.4, 6.3, 6.4
 */
export function addManualItem(cat: Catalogue, input: ManualItemInput): Catalogue {
  const sources: Record<string, Source> = { ...cat.sources };
  let sourceId = input.sourceId;
  if (sourceId === undefined) {
    sourceId = generateItemId();
    sources[sourceId] = {
      sourceId,
      type: "manual-entry",
      createdAt: new Date().toISOString(),
    };
  }

  const { product, item } = buildRecords(cat, input, sourceId, () => "confirmed");

  return validated({
    items: [...cat.items, item],
    products: { ...cat.products, [product.productId]: product },
    sources,
  });
}

/**
 * Add an item produced by receipt extraction, linked to an existing source.
 * Facts are `extracted`, except those named in `input.inferredFields`, which
 * are `inferred`. The new item is appended to `items`.
 *
 * Requirements: 1.3, 2.2, 2.3, 3.1, 6.3, 6.4
 */
export function addItemFromExtraction(
  cat: Catalogue,
  input: ExtractionInput,
  sourceId: string,
): Catalogue {
  const inferred = new Set<FieldName>(input.inferredFields ?? []);
  const confirmed = new Set<FieldName>(input.confirmedFields ?? []);
  const { product, item } = buildRecords(cat, input, sourceId, (f) =>
    confirmed.has(f) ? "confirmed" : inferred.has(f) ? "inferred" : "extracted",
  );

  return validated({
    items: [...cat.items, item],
    products: { ...cat.products, [product.productId]: product },
    sources: cat.sources,
  });
}

/**
 * Save pasted receipt text as a `receipt` Source. Creates no Item_Unit or
 * Product. Returns the new catalogue and the created Source.
 *
 * Requirements: 2.1, 2.2, 2.3, 11.1
 */
export function saveSource(cat: Catalogue, text: string): { next: Catalogue; source: Source } {
  const source: Source = {
    sourceId: generateItemId(),
    type: "receipt",
    text,
    createdAt: new Date().toISOString(),
  };
  const next = validated({ ...cat, sources: { ...cat.sources, [source.sourceId]: source } });
  return { next, source };
}

/**
 * Add one Item_Unit that references an existing Product (no new Product is
 * created). Facts are `extracted`, except those named in `input.inferredFields`,
 * which are `inferred`. The call number is allocated from the Product's category.
 * Throws CatalogueValidationError if the product or source does not exist.
 *
 * Requirements: 7.2, 7.3, 11.1
 */
export function addSiblingUnit(
  cat: Catalogue,
  productId: string,
  input: Omit<ExtractionInput, "name" | "category" | "careLinks" | "keywords">,
  sourceId: string,
): Catalogue {
  const product = cat.products[productId];
  if (product === undefined) {
    throw new CatalogueValidationError(`No product with productId "${productId}"`);
  }
  if (!(sourceId in cat.sources)) {
    throw new CatalogueValidationError(`No source with sourceId "${sourceId}"`);
  }

  const inferred = new Set<FieldName>(input.inferredFields ?? []);
  const confirmed = new Set<FieldName>(input.confirmedFields ?? []);
  const prov = (f: FieldName): Provenance =>
    confirmed.has(f) ? "confirmed" : inferred.has(f) ? "inferred" : "extracted";

  const item: ItemUnit = {
    itemId: generateItemId(),
    callNumber: nextCallNumber(resolveCategoryCode(cat, product.category.value), cat),
    productId,
    ownerLabel: fact(input.ownerLabel, prov("ownerLabel")),
    status: fact(input.status ?? "owned", prov("status")),
    sourceIds: [sourceId],
    createdAt: new Date().toISOString(),
  };
  if (input.condition !== undefined) item.condition = fact(input.condition, prov("condition"));
  if (input.location !== undefined) item.location = fact(input.location, prov("location"));

  return validated({ ...cat, items: [...cat.items, item] });
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/**
 * Items eligible for a recommendation: every item whose status is not `gone`.
 *
 * Requirement: 5.3
 */
export function getCandidateItems(cat: Catalogue): ItemUnit[] {
  return cat.items.filter((item) => item.status.value !== "gone");
}

// ---------------------------------------------------------------------------
// Status and source management
// ---------------------------------------------------------------------------

/**
 * Mark an item "not keeping": status becomes `gone`, provenance `confirmed`
 * (the user made this choice). Throws CatalogueValidationError if the item
 * does not exist.
 *
 * Requirement: 5.4
 */
export function markNotKeeping(cat: Catalogue, itemId: string): Catalogue {
  const index = cat.items.findIndex((i) => i.itemId === itemId);
  if (index === -1) {
    throw new CatalogueValidationError(`No item with itemId "${itemId}"`);
  }
  const items = cat.items.slice();
  items[index] = { ...items[index], status: fact("gone" as const, "confirmed") };
  return validated({ ...cat, items });
}

// ---------------------------------------------------------------------------
// Edits (confirmation-gated)
// ---------------------------------------------------------------------------

const EditValueSchemas = {
  ownerLabel: OwnerLabelSchema,
  status: StatusSchema,
  condition: z.string(),
  location: z.string(),
} as const;

/**
 * Apply an edit the user has explicitly confirmed. Writes the new value to
 * ownerLabel, condition, location or status, sets that fact's provenance to
 * `confirmed` (even when the value is unchanged), and leaves `itemId` and
 * `callNumber` untouched. This is the only exported function that edits an
 * existing fact; no lower-level mutator is exported, so no caller can change a
 * fact without going through the confirmation step (the Edit_Modal).
 *
 * Throws CatalogueValidationError for an unknown field, an invalid value or a
 * missing item. The input catalogue is never mutated.
 *
 * Requirements: 1.4, 2.4, 2.5, 4.3, 4.6
 */
export function applyConfirmedEdit(
  cat: Catalogue,
  itemId: string,
  field: EditableField,
  newValue: unknown,
): Catalogue {
  const fieldCheck = EditableFieldSchema.safeParse(field);
  if (!fieldCheck.success) {
    throw new CatalogueValidationError(`Field "${String(field)}" is not editable`, fieldCheck.error.issues, {
      cause: fieldCheck.error,
    });
  }

  const index = cat.items.findIndex((i) => i.itemId === itemId);
  if (index === -1) {
    throw new CatalogueValidationError(`No item with itemId "${itemId}"`);
  }

  const valueCheck = EditValueSchemas[fieldCheck.data].safeParse(newValue);
  if (!valueCheck.success) {
    throw new CatalogueValidationError(
      `Invalid value for ${field}: ${valueCheck.error.issues.map((i) => i.message).join("; ")}`,
      valueCheck.error.issues,
      { cause: valueCheck.error },
    );
  }

  const items = cat.items.slice();
  items[index] = {
    ...items[index],
    [field]: fact(valueCheck.data, "confirmed"),
  };
  return validated({ ...cat, items });
}

/**
 * Cancel a proposed edit. Nothing was written, so the catalogue is returned
 * unchanged (same reference).
 *
 * Requirement: 4.4
 */
export function cancelEdit(cat: Catalogue): Catalogue {
  return cat;
}

/**
 * Remove a source. Refuses, returning the catalogue unchanged (same
 * reference), if any item still references it. An unknown source id is
 * likewise a no-op.
 *
 * Requirement: 3.5
 */
export function removeSource(cat: Catalogue, sourceId: string): Catalogue {
  if (!(sourceId in cat.sources)) return cat;
  if (cat.items.some((item) => item.sourceIds.includes(sourceId))) return cat;
  const { [sourceId]: _removed, ...sources } = cat.sources;
  return validated({ ...cat, sources });
}

/**
 * Delete one item. Its product is deleted too when no other item uses it, and
 * so are its receipt or manual-entry sources that no other item references
 * (sample data sources are kept). An unknown item id is a no-op.
 */
export function removeItem(cat: Catalogue, itemId: string): Catalogue {
  const target = cat.items.find((i) => i.itemId === itemId);
  if (!target) return cat;
  const items = cat.items.filter((i) => i.itemId !== itemId);
  const products = items.some((i) => i.productId === target.productId)
    ? cat.products
    : Object.fromEntries(Object.entries(cat.products).filter(([id]) => id !== target.productId));
  const stillUsed = new Set(items.flatMap((i) => i.sourceIds));
  const sources = Object.fromEntries(
    Object.entries(cat.sources).filter(
      ([id, s]) => !target.sourceIds.includes(id) || stillUsed.has(id) || s.type === "sample-data",
    ),
  );
  return validated({ items, products, sources });
}
