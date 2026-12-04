import sampleItems from "../../../data/sample-catalogue/items.json";
import sampleProducts from "../../../data/sample-catalogue/products.json";
import sampleSources from "../../../data/sample-catalogue/sources.json";
import { exportZip as exportCatalogueZip } from "./export";
import {
  addItemFromExtraction as addItemFromExtractionRule,
  addManualItem as addManualItemRule,
  addSiblingUnit as addSiblingUnitRule,
  applyConfirmedEdit,
  removeItem as removeItemRule,
  getCandidateItems,
  saveSource as saveSourceRule,
} from "./rules";
import { filterItems } from "./search";
import {
  CatalogueSchema,
  CatalogueStorageError,
  CatalogueValidationError,
  type Catalogue,
  type EditableField,
  type ExtractionInput,
  type ItemUnit,
  type ManualItemInput,
  type Source,
} from "./types";

export const DB_NAME = "booshelf";
export const DB_VERSION = 1;
export const STORE_NAME = "catalogue";
export const CATALOGUE_KEY = "catalogue";

/** The bundled sample catalogue, in `Catalogue` shape (validated before use). */
export const SAMPLE_CATALOGUE = {
  items: sampleItems,
  products: sampleProducts,
  sources: sampleSources,
} as unknown as Catalogue;

/**
 * Pure seeding rule: returns `existing` untouched (same reference) when
 * storage already holds a catalogue, otherwise the sample catalogue.
 * "Empty" means no stored document, so a stored catalogue with zero items is
 * user data and is never overwritten.
 *
 * Requirements: 9.1, 9.5
 */
export function seedIfEmpty(
  existing: Catalogue | null | undefined,
  sample: Catalogue,
): Catalogue {
  return existing ?? sample;
}

export interface CatalogueStoreOptions {
  /** IndexedDB factory; defaults to `globalThis.indexedDB`. */
  indexedDB?: IDBFactory;
  /** Database name; defaults to "booshelf". */
  dbName?: string;
  /** Catalogue used to seed empty storage; defaults to the bundled sample. */
  sample?: Catalogue;
}

function storageError(message: string, cause?: unknown): CatalogueStorageError {
  return new CatalogueStorageError(message, { cause });
}

function parseCatalogue(value: unknown, what: string): Catalogue {
  const result = CatalogueSchema.safeParse(value);
  if (!result.success) {
    throw storageError(
      `${what} is invalid: ${result.error.issues.map((i) => i.message).join("; ")}`,
      result.error,
    );
  }
  return value as Catalogue;
}

/**
 * The only module that touches IndexedDB. The catalogue is one document in
 * the `catalogue` object store under a constant key. Every mutation is a
 * single read-validate-write transaction, so a rejected write leaves the
 * stored document untouched.
 *
 * Mutators are limited to adding items and `confirmEdit` (Requirement 4.6).
 */
export class CatalogueStore {
  private readonly factory: IDBFactory | undefined;
  private readonly dbName: string;
  private readonly sample: Catalogue;
  private dbPromise: Promise<IDBDatabase> | undefined;

  constructor(options: CatalogueStoreOptions = {}) {
    this.factory = options.indexedDB ?? globalThis.indexedDB;
    this.dbName = options.dbName ?? DB_NAME;
    this.sample = options.sample ?? SAMPLE_CATALOGUE;
  }

  async getCatalogue(): Promise<Catalogue> {
    return this.transact((base) => ({ result: base, write: false }));
  }

  async addManualItem(input: ManualItemInput): Promise<ItemUnit> {
    return this.transact((base) => {
      const next = addManualItemRule(base, input);
      return { next, result: next, write: true };
    }).then(lastItem);
  }

  async addItemFromExtraction(input: ExtractionInput, sourceId: string): Promise<ItemUnit> {
    return this.transact((base) => {
      const next = addItemFromExtractionRule(base, input, sourceId);
      return { next, result: next, write: true };
    }).then(lastItem);
  }

  /** Persist pasted receipt text as a `receipt` Source; creates no items or products. */
  async saveReceiptSource(text: string): Promise<Source> {
    return this.transact((base) => {
      const { next, source } = saveSourceRule(base, text);
      return { next, result: source, write: true };
    });
  }

  /** Persist one Item_Unit that references an existing Product. */
  async addSiblingUnit(
    productId: string,
    input: Parameters<typeof addSiblingUnitRule>[2],
    sourceId: string,
  ): Promise<ItemUnit> {
    return this.transact((base) => {
      const next = addSiblingUnitRule(base, productId, input, sourceId);
      return { next, result: next, write: true };
    }).then(lastItem);
  }

  async confirmEdit(itemId: string, field: EditableField, newValue: unknown): Promise<ItemUnit> {
    const next = await this.transact((base) => {
      const edited = applyConfirmedEdit(base, itemId, field, newValue);
      return { next: edited, result: edited, write: true };
    });
    const item = next.items.find((i) => i.itemId === itemId);
    /* c8 ignore next */
    if (!item) throw new CatalogueValidationError(`No item with itemId "${itemId}"`);
    return item;
  }

  /** Delete one item, plus its product and sources when nothing else uses them. */
  async removeItem(itemId: string): Promise<void> {
    await this.transact((base) => {
      if (!base.items.some((i) => i.itemId === itemId)) {
        throw new CatalogueValidationError(`No item with itemId "${itemId}"`);
      }
      return { next: removeItemRule(base, itemId), result: undefined, write: true };
    });
  }
  async search(query: string): Promise<ItemUnit[]> {
    const cat = await this.getCatalogue();
    return filterItems(cat.items, cat.products, query);
  }

  async getCandidates(): Promise<ItemUnit[]> {
    return getCandidateItems(await this.getCatalogue());
  }

  async exportZip(): Promise<Uint8Array> {
    return exportCatalogueZip(await this.getCatalogue());
  }

  // -------------------------------------------------------------------------
  // IndexedDB plumbing (private)
  // -------------------------------------------------------------------------

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    const promise = new Promise<IDBDatabase>((resolve, reject) => {
      if (!this.factory) {
        reject(storageError("IndexedDB is not available"));
        return;
      }
      let request: IDBOpenDBRequest;
      try {
        request = this.factory.open(this.dbName, DB_VERSION);
      } catch (cause) {
        reject(storageError("Failed to open IndexedDB", cause));
        return;
      }
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(storageError("Failed to open IndexedDB", request.error));
      request.onblocked = () => reject(storageError("IndexedDB open was blocked"));
    });
    // Do not cache a failed open, so a later call can retry.
    promise.catch(() => {
      if (this.dbPromise === promise) this.dbPromise = undefined;
    });
    this.dbPromise = promise;
    return promise;
  }

  /**
   * Run one atomic read-compute-write cycle. `fn` receives the stored
   * catalogue (or the seeded sample when storage is empty) and returns the
   * value to resolve with plus, when `write` is set, the catalogue to persist
   * (validated first). If `fn` throws, the transaction is aborted and nothing
   * is written. Seeding itself is persisted on first load.
   */
  private async transact<T>(
    fn: (base: Catalogue) => { result: T; next?: Catalogue; write: boolean },
  ): Promise<T> {
    const db = await this.openDb();

    return new Promise<T>((resolve, reject) => {
      let outcome: { value: T } | undefined;
      let failure: unknown;

      let tx: IDBTransaction;
      try {
        tx = db.transaction(STORE_NAME, "readwrite");
      } catch (cause) {
        reject(storageError("Failed to start IndexedDB transaction", cause));
        return;
      }

      const fail = (error: unknown) => {
        if (failure === undefined) failure = error;
        try {
          tx.abort();
        } catch {
          // Already finished or aborting.
        }
      };

      tx.oncomplete = () => {
        if (outcome) resolve(outcome.value);
        else reject(failure ?? storageError("IndexedDB transaction ended without a result"));
      };
      tx.onabort = () => {
        reject(failure ?? storageError("IndexedDB transaction aborted", tx.error));
      };
      tx.onerror = () => {
        if (failure === undefined) failure = storageError("IndexedDB request failed", tx.error);
      };

      let os: IDBObjectStore;
      let getReq: IDBRequest;
      try {
        os = tx.objectStore(STORE_NAME);
        getReq = os.get(CATALOGUE_KEY);
      } catch (cause) {
        fail(storageError("Failed to read the catalogue", cause));
        return;
      }

      getReq.onsuccess = () => {
        try {
          const stored: unknown = getReq.result;
          const existing =
            stored === undefined ? undefined : parseCatalogue(stored, "Stored catalogue");
          const base = seedIfEmpty(existing, this.sample);
          if (existing === undefined) parseCatalogue(base, "Sample catalogue");
          const step = fn(base);
          let toWrite: Catalogue | undefined;
          if (step.write) {
            // Validate before persisting (Requirements 4.6, 9.1).
            const check = CatalogueSchema.safeParse(step.next);
            if (!check.success) {
              throw new CatalogueValidationError(
                `Invalid catalogue: ${check.error.issues.map((i) => i.message).join("; ")}`,
                check.error.issues,
                { cause: check.error },
              );
            }
            toWrite = step.next;
          } else if (existing === undefined) {
            toWrite = base; // persist the seed
          }
          if (toWrite) os.put(toWrite, CATALOGUE_KEY);
          outcome = { value: step.result };
        } catch (error) {
          fail(error);
        }
      };
      getReq.onerror = () => fail(storageError("Failed to read the catalogue", getReq.error));
    });
  }
}

function lastItem(cat: Catalogue): ItemUnit {
  return cat.items[cat.items.length - 1];
}
