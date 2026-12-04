import { z } from "zod";

// ---------------------------------------------------------------------------
// Enum schemas and types
// ---------------------------------------------------------------------------

export const ProvenanceSchema = z.enum(["extracted", "inferred", "confirmed"]);
export const StatusSchema = z.enum(["owned", "lent-out", "broken", "gone"]);
export const OwnerLabelSchema = z.enum(["personal", "shared"]);
export const SourceTypeSchema = z.enum(["receipt", "manual-entry", "sample-data"]);

export type Provenance = z.infer<typeof ProvenanceSchema>;
export type Status = z.infer<typeof StatusSchema>;
export type OwnerLabel = z.infer<typeof OwnerLabelSchema>;
export type SourceType = z.infer<typeof SourceTypeSchema>;

// ---------------------------------------------------------------------------
// Fact
// ---------------------------------------------------------------------------

export interface Fact<T> {
  value: T;
  provenance: Provenance;
}

export const FactSchema = <T extends z.ZodTypeAny>(value: T) =>
  z.object({ value, provenance: ProvenanceSchema });

// ---------------------------------------------------------------------------
// Identifier schemas
// ---------------------------------------------------------------------------

/** Call_Number: three uppercase letters, hyphen, four digits (e.g. KIT-0007). */
export const CallNumberSchema = z.string().regex(/^[A-Z]{3}-\d{4}$/);

// ---------------------------------------------------------------------------
// Entity types
// ---------------------------------------------------------------------------

export interface Source {
  sourceId: string;
  type: SourceType;
  /** Extracted/pasted text; undefined for binary-only sources. */
  text?: string;
  /** Reference to a stored image blob, if any. */
  binaryRef?: string;
  /** ISO timestamp. */
  createdAt: string;
}

export interface Product {
  productId: string;
  name: Fact<string>;
  category: Fact<string>;
  /** Care link URLs. */
  careLinks: Fact<string>[];
  keywords: Fact<string[]>;
}

export interface ItemUnit {
  /** Stable Item_ID (uuid). */
  itemId: string;
  /** Stable Call_Number, e.g. "KIT-0007". */
  callNumber: string;
  productId: string;
  ownerLabel: Fact<OwnerLabel>;
  status: Fact<Status>;
  condition?: Fact<string>;
  location?: Fact<string>;
  /** At least one (Requirement 3.1). */
  sourceIds: string[];
  /** ISO timestamp. */
  createdAt: string;
}

export interface Catalogue {
  items: ItemUnit[];
  products: Record<string, Product>;
  sources: Record<string, Source>;
}

// ---------------------------------------------------------------------------
// Entity schemas
// ---------------------------------------------------------------------------

export const SourceSchema = z.object({
  sourceId: z.string().min(1),
  type: SourceTypeSchema,
  text: z.string().optional(),
  binaryRef: z.string().optional(),
  createdAt: z.string().min(1),
});

export const ProductSchema = z.object({
  productId: z.string().min(1),
  name: FactSchema(z.string()),
  category: FactSchema(z.string()),
  careLinks: z.array(FactSchema(z.string())),
  keywords: FactSchema(z.array(z.string())),
});

export const ItemUnitSchema = z.object({
  itemId: z.string().min(1),
  callNumber: CallNumberSchema,
  productId: z.string().min(1),
  ownerLabel: FactSchema(OwnerLabelSchema),
  status: FactSchema(StatusSchema),
  condition: FactSchema(z.string()).optional(),
  location: FactSchema(z.string()).optional(),
  sourceIds: z.array(z.string().min(1)).min(1),
  createdAt: z.string().min(1),
});

export const CatalogueSchema = z
  .object({
    items: z.array(ItemUnitSchema),
    products: z.record(z.string(), ProductSchema),
    sources: z.record(z.string(), SourceSchema),
  })
  .superRefine((cat, ctx) => {
    // Referential integrity: every item points at an existing product and
    // only at existing sources (Requirements 1.3, 3.1; PBT-2).
    cat.items.forEach((item, i) => {
      if (!(item.productId in cat.products)) {
        ctx.addIssue({
          code: "custom",
          path: ["items", i, "productId"],
          message: `Unknown productId "${item.productId}"`,
        });
      }
      item.sourceIds.forEach((sid, j) => {
        if (!(sid in cat.sources)) {
          ctx.addIssue({
            code: "custom",
            path: ["items", i, "sourceIds", j],
            message: `Unknown sourceId "${sid}"`,
          });
        }
      });
    });
  });

// ---------------------------------------------------------------------------
// Edit and creation inputs
// ---------------------------------------------------------------------------

/** The four fields the Edit_Modal may change (Requirement 4.1). */
export const EDITABLE_FIELDS = ["ownerLabel", "condition", "location", "status"] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];
export const EditableFieldSchema = z.enum(EDITABLE_FIELDS);

/** Input for adding an item by hand. All facts are written as `confirmed`. */
export interface ManualItemInput {
  name: string;
  category: string;
  careLinks?: string[];
  keywords?: string[];
  ownerLabel: OwnerLabel;
  status?: Status; // defaults to "owned"
  condition?: string;
  location?: string;
  /** Existing source to link; if omitted a synthetic `manual-entry` source is created. */
  sourceId?: string;
}

/** Input for adding an item from receipt extraction. */
export interface ExtractionInput {
  name: string;
  category: string;
  careLinks?: string[];
  keywords?: string[];
  ownerLabel: OwnerLabel;
  status?: Status; // defaults to "owned"
  condition?: string;
  location?: string;
  /**
   * Names of fields whose values were derived by the system rather than read
   * from the receipt. These are stored as `inferred`; all others `extracted`.
   */
  inferredFields?: Array<
    "name" | "category" | "careLinks" | "keywords" | "ownerLabel" | "status" | "condition" | "location"
  >;
  /**
   * Names of fields the user edited or confirmed before filing. These are
   * stored as `confirmed`, taking precedence over `inferredFields`.
   */
  confirmedFields?: Array<
    "name" | "category" | "careLinks" | "keywords" | "ownerLabel" | "status" | "condition" | "location"
  >;
}

// ---------------------------------------------------------------------------
// Typed errors
// ---------------------------------------------------------------------------

export class CatalogueValidationError extends Error {
  readonly issues: z.core.$ZodIssue[];
  constructor(message: string, issues: z.core.$ZodIssue[] = [], options?: { cause?: unknown }) {
    super(message, options);
    this.name = "CatalogueValidationError";
    this.issues = issues;
    Object.setPrototypeOf(this, CatalogueValidationError.prototype);
  }
}

export class CatalogueStorageError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "CatalogueStorageError";
    Object.setPrototypeOf(this, CatalogueStorageError.prototype);
  }
}

export class CatalogueExportError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "CatalogueExportError";
    Object.setPrototypeOf(this, CatalogueExportError.prototype);
  }
}

export class CatalogueImportError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "CatalogueImportError";
    Object.setPrototypeOf(this, CatalogueImportError.prototype);
  }
}
