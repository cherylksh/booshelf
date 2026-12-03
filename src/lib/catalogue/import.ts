import JSZip from "jszip";
import { z } from "zod";
import {
  FRONT_MATTER_DELIMITER,
  ITEMS_DIR,
  PRODUCTS_FILE,
  SOURCES_MANIFEST_FILE,
  itemFileName,
} from "./export";
import type { ItemFrontMatter, ProductsFile, SourcesManifest } from "./export";
import {
  CatalogueImportError,
  CatalogueSchema,
  ItemUnitSchema,
  ProductSchema,
  SourceTypeSchema,
} from "./types";
import type { Catalogue, ItemUnit, Source } from "./types";

/**
 * Test-only import of an archive produced by `exportZip` (Requirement 10.11).
 * There is deliberately no UI entry point. Any malformed input rejects with
 * CatalogueImportError; a partial catalogue is never returned.
 */

const SchemaJsonSchema = z.object({ schemaVersion: z.string().min(1) }).passthrough();

const ItemFrontMatterSchema = ItemUnitSchema.extend({ schemaVersion: z.string().min(1) });

const ProductsFileSchema = z.object({
  schemaVersion: z.string().min(1),
  products: z.record(z.string(), ProductSchema),
});

const SourcesManifestSchema = z.object({
  schemaVersion: z.string().min(1),
  sources: z.array(
    z.object({
      sourceId: z.string().min(1),
      type: SourceTypeSchema,
      binaryRef: z.string().optional(),
      createdAt: z.string().min(1),
      file: z.string().min(1),
      hasText: z.boolean(),
    }),
  ),
});

function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ");
}

function parseJson(text: string, where: string): unknown {
  try {
    return JSON.parse(text);
  } catch (cause) {
    throw new CatalogueImportError(`${where} is not valid JSON`, { cause });
  }
}

function validate<T extends z.ZodTypeAny>(schema: T, value: unknown, where: string): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new CatalogueImportError(`${where} is invalid: ${describeIssues(result.error)}`, {
      cause: result.error,
    });
  }
  return result.data;
}

async function readText(zip: JSZip, path: string): Promise<string> {
  const file = zip.file(path);
  if (!file) throw new CatalogueImportError(`Archive is missing ${path}`);
  return file.async("string");
}

/** Extract and parse the JSON front matter block of an item file. */
function parseFrontMatter(markdown: string, where: string): unknown {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  if (lines[0] !== FRONT_MATTER_DELIMITER) {
    throw new CatalogueImportError(`${where} does not start with a front matter block`);
  }
  const end = lines.indexOf(FRONT_MATTER_DELIMITER, 1);
  if (end === -1) {
    throw new CatalogueImportError(`${where} has an unterminated front matter block`);
  }
  return parseJson(lines.slice(1, end).join("\n"), `Front matter of ${where}`);
}

export async function importZip(bytes: Uint8Array): Promise<Catalogue> {
  try {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(bytes);
    } catch (cause) {
      throw new CatalogueImportError("Input is not a valid ZIP archive", { cause });
    }

    // schema.json: must exist and declare a version.
    const schema = validate(
      SchemaJsonSchema,
      parseJson(await readText(zip, "schema.json"), "schema.json"),
      "schema.json",
    );

    const productsFile: ProductsFile = validate(
      ProductsFileSchema,
      parseJson(await readText(zip, PRODUCTS_FILE), PRODUCTS_FILE),
      PRODUCTS_FILE,
    );
    const manifest: SourcesManifest = validate(
      SourcesManifestSchema,
      parseJson(await readText(zip, SOURCES_MANIFEST_FILE), SOURCES_MANIFEST_FILE),
      SOURCES_MANIFEST_FILE,
    );
    for (const [version, where] of [
      [productsFile.schemaVersion, PRODUCTS_FILE],
      [manifest.schemaVersion, SOURCES_MANIFEST_FILE],
    ] as const) {
      if (version !== schema.schemaVersion) {
        throw new CatalogueImportError(
          `${where} schemaVersion "${version}" does not match schema.json "${schema.schemaVersion}"`,
        );
      }
    }

    for (const [key, product] of Object.entries(productsFile.products)) {
      if (key !== product.productId) {
        throw new CatalogueImportError(`${PRODUCTS_FILE} key "${key}" differs from its productId`);
      }
    }

    // Sources: text only when hasText is true.
    const sources: Record<string, Source> = {};
    for (const entry of manifest.sources) {
      if (entry.sourceId in sources) {
        throw new CatalogueImportError(`Duplicate sourceId "${entry.sourceId}" in ${SOURCES_MANIFEST_FILE}`);
      }
      const source: Source = {
        sourceId: entry.sourceId,
        type: entry.type,
        createdAt: entry.createdAt,
      };
      if (entry.binaryRef !== undefined) source.binaryRef = entry.binaryRef;
      if (entry.hasText) source.text = await readText(zip, entry.file);
      else if (!zip.file(entry.file)) {
        throw new CatalogueImportError(`Archive is missing ${entry.file}`);
      }
      sources[entry.sourceId] = source;
    }

    // Items, in archive order.
    const itemPaths = Object.keys(zip.files).filter(
      (name) => name.startsWith(ITEMS_DIR) && !zip.files[name].dir,
    );
    const items: ItemUnit[] = [];
    const itemIds = new Set<string>();
    for (const path of itemPaths) {
      if (!path.endsWith(".md")) {
        throw new CatalogueImportError(`Unexpected file ${path} in ${ITEMS_DIR}`);
      }
      const fm: Omit<ItemFrontMatter, never> & { schemaVersion: string } = validate(
        ItemFrontMatterSchema,
        parseFrontMatter(await readText(zip, path), path),
        `Front matter of ${path}`,
      ) as ItemFrontMatter;
      if (fm.schemaVersion !== schema.schemaVersion) {
        throw new CatalogueImportError(`${path} schemaVersion "${fm.schemaVersion}" does not match schema.json`);
      }
      if (itemFileName(fm.callNumber) !== path) {
        throw new CatalogueImportError(`${path} does not match its callNumber "${fm.callNumber}"`);
      }
      if (itemIds.has(fm.itemId)) {
        throw new CatalogueImportError(`Duplicate itemId "${fm.itemId}"`);
      }
      itemIds.add(fm.itemId);
      const { schemaVersion: _omit, ...item } = fm;
      items.push(item);
    }

    // Final whole-catalogue validation, including referential integrity.
    return validate(
      CatalogueSchema,
      { items, products: productsFile.products, sources },
      "Catalogue",
    ) as Catalogue;
  } catch (error) {
    if (error instanceof CatalogueImportError) throw error;
    throw new CatalogueImportError("Failed to import catalogue", { cause: error });
  }
}
