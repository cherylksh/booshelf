import JSZip from "jszip";
import { CatalogueExportError } from "./types";
import type { Catalogue, ItemUnit, Product, Source } from "./types";

/**
 * Export format (documented in the archive's README.md and schema.json):
 *
 *   README.md        human/AI readable description
 *   schema.json      versioned record format description
 *   products.json   all Products, keyed by productId (JSON)
 *   sources.json    metadata for every Source, in order (JSON)
 *   items/{CALL}.md  one file per ItemUnit: JSON front matter + notes
 *   sources/{id}.txt one file per Source, holding its raw text
 *
 * Item front matter is a JSON object (JSON is valid YAML) between two lines
 * that consist solely of `---`. JSON.stringify never emits a line that is just
 * `---`, so the block is unambiguous and import can parse it losslessly.
 */
export const EXPORT_SCHEMA_VERSION = "1.0.0";
export const FRONT_MATTER_DELIMITER = "---";
export const ITEMS_DIR = "items/";
export const SOURCES_DIR = "sources/";
export const PRODUCTS_FILE = "products.json";
export const SOURCES_MANIFEST_FILE = "sources.json";

/** Front matter of one item file. */
export interface ItemFrontMatter {
  schemaVersion: string;
  itemId: string;
  callNumber: string;
  productId: string;
  ownerLabel: ItemUnit["ownerLabel"];
  status: ItemUnit["status"];
  condition?: ItemUnit["condition"];
  location?: ItemUnit["location"];
  sourceIds: string[];
  createdAt: string;
}

/** One entry of sources.json. `file` is the path inside the archive. */
export interface SourceManifestEntry {
  sourceId: string;
  type: Source["type"];
  binaryRef?: string;
  createdAt: string;
  file: string;
  /** False when the source had no text (file is then empty). */
  hasText: boolean;
}

export interface ProductsFile {
  schemaVersion: string;
  products: Record<string, Product>;
}

export interface SourcesManifest {
  schemaVersion: string;
  sources: SourceManifestEntry[];
}

/** Archive file name for a source id (path-safe, reversible). */
export function sourceFileName(sourceId: string): string {
  return `${SOURCES_DIR}${encodeURIComponent(sourceId)}.txt`;
}

export function itemFileName(callNumber: string): string {
  return `${ITEMS_DIR}${callNumber}.md`;
}

export function itemToFrontMatter(item: ItemUnit): ItemFrontMatter {
  const fm: ItemFrontMatter = {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    itemId: item.itemId,
    callNumber: item.callNumber,
    productId: item.productId,
    ownerLabel: item.ownerLabel,
    status: item.status,
    sourceIds: item.sourceIds,
    createdAt: item.createdAt,
  };
  if (item.condition !== undefined) fm.condition = item.condition;
  if (item.location !== undefined) fm.location = item.location;
  return fm;
}

export function renderItemMarkdown(item: ItemUnit, product: Product | undefined): string {
  const fm = JSON.stringify(itemToFrontMatter(item), null, 2);
  const title = product ? `${product.name.value} (${item.callNumber})` : item.callNumber;
  return [
    FRONT_MATTER_DELIMITER,
    fm,
    FRONT_MATTER_DELIMITER,
    "",
    `# ${title.replace(/\s+/g, " ")}`,
    "",
    "## Notes",
    "",
    "_No notes yet. The facts and their provenance labels (extracted, inferred, confirmed) are in the header above._",
    "",
  ].join("\n");
}

const README = `# Booshelf catalogue export

This archive is a complete copy of a household catalogue of owned items. It uses
only Markdown and JSON, so it can be read by a person, an AI, or any tool
without the Booshelf app.

## Layout

- \`README.md\`: this file.
- \`schema.json\`: versioned description of the record formats (schema version ${EXPORT_SCHEMA_VERSION}).
- \`products.json\`: every product (model or type), keyed by productId. Several items can share one product.
- \`sources.json\`: metadata for every source (receipt or other input document).
- \`items/\`: one Markdown file per owned item, named after its call number (for example \`KIT-0007.md\`).
- \`sources/\`: one \`.txt\` file per source, containing the saved receipt or pasted text. A source added by hand, or one without text, has an empty file.

## Item files

Each file starts with a header block between two lines containing only \`---\`.
The header is a JSON object. It holds the item's identity (\`itemId\`, \`callNumber\`, \`productId\`),
its facts (\`ownerLabel\`, \`status\`, and optionally \`condition\` and \`location\`),
the \`sourceIds\` of the receipts it came from, and \`createdAt\`.
After the header comes a human-readable notes section.

## Facts and provenance

Every fact is an object \`{ "value": ..., "provenance": ... }\`. Provenance says where the value came from:

- \`extracted\`: read from a receipt without human review.
- \`inferred\`: derived by the system from other facts.
- \`confirmed\`: typed or accepted by the person.

## Status values

\`owned\`, \`lent-out\`, \`broken\`, \`gone\`. Items marked \`gone\` are no longer owned.

## Linking

An item's \`productId\` is a key in \`products.json\`. Each id in an item's \`sourceIds\` matches a \`sourceId\` in \`sources.json\`, whose \`file\` field gives the path under \`sources/\`.
`;

const factSchema = (valueSchema: unknown) => ({
  type: "object",
  required: ["value", "provenance"],
  properties: {
    value: valueSchema,
    provenance: { enum: ["extracted", "inferred", "confirmed"] },
  },
  additionalProperties: false,
});

function buildSchemaJson(): unknown {
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    title: "Booshelf catalogue export",
    schemaVersion: EXPORT_SCHEMA_VERSION,
    description:
      "Record formats used in this archive. ItemUnit is stored as JSON front matter in items/{callNumber}.md. Product records are in products.json. Source metadata is in sources.json.",
    $defs: {
      Fact: {
        type: "object",
        description: "A value with a provenance label.",
        required: ["value", "provenance"],
        properties: {
          value: {},
          provenance: { enum: ["extracted", "inferred", "confirmed"] },
        },
      },
      ItemUnit: {
        type: "object",
        required: [
          "schemaVersion",
          "itemId",
          "callNumber",
          "productId",
          "ownerLabel",
          "status",
          "sourceIds",
          "createdAt",
        ],
        properties: {
          schemaVersion: { type: "string" },
          itemId: { type: "string", description: "Stable opaque identifier." },
          callNumber: { type: "string", pattern: "^[A-Z]{3}-\\d{4}$" },
          productId: { type: "string" },
          ownerLabel: factSchema({ enum: ["personal", "shared"] }),
          status: factSchema({ enum: ["owned", "lent-out", "broken", "gone"] }),
          condition: factSchema({ type: "string" }),
          location: factSchema({ type: "string" }),
          sourceIds: { type: "array", items: { type: "string" }, minItems: 1 },
          createdAt: { type: "string", description: "ISO timestamp." },
        },
      },
      Product: {
        type: "object",
        required: ["productId", "name", "category", "careLinks", "keywords"],
        properties: {
          productId: { type: "string" },
          name: factSchema({ type: "string" }),
          category: factSchema({ type: "string" }),
          careLinks: { type: "array", items: factSchema({ type: "string" }) },
          keywords: factSchema({ type: "array", items: { type: "string" } }),
        },
      },
      SourceManifestEntry: {
        type: "object",
        required: ["sourceId", "type", "createdAt", "file", "hasText"],
        properties: {
          sourceId: { type: "string" },
          type: { enum: ["receipt", "manual-entry", "sample-data"] },
          binaryRef: { type: "string" },
          createdAt: { type: "string" },
          file: { type: "string", description: "Path of the text file inside the archive." },
          hasText: { type: "boolean" },
        },
      },
    },
  };
}

/** Export the whole catalogue as a ZIP archive. Rejects with CatalogueExportError. */
export async function exportZip(catalogue: Catalogue): Promise<Uint8Array> {
  try {
    const zip = new JSZip();
    const date = new Date(0); // deterministic entry timestamps
    const add = (name: string, content: string) => zip.file(name, content, { date });

    // Call numbers name the files, so duplicates would silently overwrite.
    const seen = new Set<string>();
    for (const item of catalogue.items) {
      if (seen.has(item.callNumber)) {
        throw new Error(`Duplicate call number "${item.callNumber}"`);
      }
      seen.add(item.callNumber);
    }

    add("README.md", README);
    add("schema.json", JSON.stringify(buildSchemaJson(), null, 2) + "\n");

    const productsFile: ProductsFile = {
      schemaVersion: EXPORT_SCHEMA_VERSION,
      products: catalogue.products,
    };
    add(PRODUCTS_FILE, JSON.stringify(productsFile, null, 2) + "\n");

    zip.folder("items");
    for (const item of catalogue.items) {
      add(itemFileName(item.callNumber), renderItemMarkdown(item, catalogue.products[item.productId]));
    }

    zip.folder("sources");
    const entries: SourceManifestEntry[] = [];
    for (const source of Object.values(catalogue.sources)) {
      const file = sourceFileName(source.sourceId);
      // The model stores no binary bytes, so every source is written as text.
      add(file, source.text ?? "");
      const entry: SourceManifestEntry = {
        sourceId: source.sourceId,
        type: source.type,
        createdAt: source.createdAt,
        file,
        hasText: source.text !== undefined,
      };
      if (source.binaryRef !== undefined) entry.binaryRef = source.binaryRef;
      entries.push(entry);
    }
    const manifest: SourcesManifest = { schemaVersion: EXPORT_SCHEMA_VERSION, sources: entries };
    add(SOURCES_MANIFEST_FILE, JSON.stringify(manifest, null, 2) + "\n");

    return await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  } catch (cause) {
    throw new CatalogueExportError("Failed to export catalogue", { cause });
  }
}
