"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CatalogueStore } from "./store";
import {
  CatalogueStorageError,
  type Catalogue,
  type EditableField,
  type ExtractionInput,
  type ItemUnit,
  type ManualItemInput,
  type Source,
} from "./types";

export interface UseCatalogue {
  /** Last good catalogue; null until the first successful load. */
  catalogue: Catalogue | null;
  /** True until the first load attempt settles. */
  loading: boolean;
  /** Set when storage fails; the previous `catalogue` stays available. */
  storageError: CatalogueStorageError | null;
  dismissStorageError: () => void;
  reload: () => Promise<void>;
  addManualItem: (input: ManualItemInput) => Promise<ItemUnit>;
  addItemFromExtraction: (input: ExtractionInput, sourceId: string) => Promise<ItemUnit>;
  confirmEdit: (itemId: string, field: EditableField, newValue: unknown) => Promise<ItemUnit>;
  /** Delete one item (and its product and sources when unused elsewhere). */
  removeItem: (itemId: string) => Promise<void>;
  /** Persist pasted receipt text as a `receipt` Source (no items or products). */
  saveReceiptSource: (text: string) => Promise<Source>;
  /** Persist one Item_Unit that references an existing Product. */
  addSiblingUnit: (
    productId: string,
    input: Parameters<CatalogueStore["addSiblingUnit"]>[1],
    sourceId: string,
  ) => Promise<ItemUnit>;
  /** Resolves with the zip bytes; rejects (e.g. CatalogueExportError) so the caller can offer a retry. */
  exportZip: () => Promise<Uint8Array>;
}

let sharedStore: CatalogueStore | undefined;

function getStore(): CatalogueStore {
  sharedStore ??= new CatalogueStore();
  return sharedStore;
}

function asStorageError(error: unknown): CatalogueStorageError {
  return error instanceof CatalogueStorageError
    ? error
    : new CatalogueStorageError("The catalogue could not be read or saved", { cause: error });
}

/**
 * React binding for CatalogueStore. Keeps the last successfully loaded
 * catalogue in memory, so a failed read or write never blanks the screen;
 * the failure is reported through `storageError` instead.
 *
 * Validation and export errors are rethrown to the caller (the form or
 * button that triggered them) and do not set `storageError`.
 *
 * Requirements: 5.5, 7.1, 7.2
 */
export function useCatalogue(store?: CatalogueStore): UseCatalogue {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [loading, setLoading] = useState(true);
  const [storageError, setStorageError] = useState<CatalogueStorageError | null>(null);
  const storeRef = useRef<CatalogueStore | null>(store ?? null);
  const mounted = useRef(true);

  const resolveStore = useCallback((): CatalogueStore => {
    storeRef.current ??= getStore();
    return storeRef.current;
  }, []);

  const reload = useCallback(async () => {
    try {
      const next = await resolveStore().getCatalogue();
      if (!mounted.current) return;
      setCatalogue(next);
      setStorageError(null);
    } catch (error) {
      if (!mounted.current) return;
      setStorageError(asStorageError(error));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [resolveStore]);

  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => {
      mounted.current = false;
    };
  }, [reload]);

  /** Run a store call, surface storage failures, refresh state on success. */
  const run = useCallback(
    async <T,>(op: (s: CatalogueStore) => Promise<T>, refresh: boolean): Promise<T> => {
      try {
        const result = await op(resolveStore());
        if (refresh) await reload();
        return result;
      } catch (error) {
        if (error instanceof CatalogueStorageError && mounted.current) setStorageError(error);
        throw error;
      }
    },
    [resolveStore, reload],
  );

  return {
    catalogue,
    loading,
    storageError,
    dismissStorageError: useCallback(() => setStorageError(null), []),
    reload,
    addManualItem: useCallback((input) => run((s) => s.addManualItem(input), true), [run]),
    addItemFromExtraction: useCallback(
      (input, sourceId) => run((s) => s.addItemFromExtraction(input, sourceId), true),
      [run],
    ),
    confirmEdit: useCallback(
      (itemId, field, newValue) => run((s) => s.confirmEdit(itemId, field, newValue), true),
      [run],
    ),
    removeItem: useCallback((itemId) => run((s) => s.removeItem(itemId), true), [run]),
    saveReceiptSource: useCallback((text) => run((s) => s.saveReceiptSource(text), true), [run]),
    addSiblingUnit: useCallback(
      (productId, input, sourceId) => run((s) => s.addSiblingUnit(productId, input, sourceId), true),
      [run],
    ),
    exportZip: useCallback(() => run((s) => s.exportZip(), false), [run]),
  };
}
