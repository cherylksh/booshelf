"use client";

import Link from "next/link";
import { useState } from "react";
import { CardDrawer } from "../components/CardDrawer";
import { CatalogueExportError, CatalogueStorageError } from "../lib/catalogue/types";
import { useCatalogue } from "../lib/catalogue/useCatalogue";

function downloadBytes(bytes: Uint8Array, filename: string) {
  const blob = new Blob([bytes as BlobPart], { type: "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function HomePage() {
  const { catalogue, loading, storageError, dismissStorageError, exportZip } = useCatalogue();
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);

  async function handleExport() {
    setExporting(true);
    setExportFailed(false);
    try {
      downloadBytes(await exportZip(), "booshelf-catalogue.zip");
    } catch (error) {
      if (error instanceof CatalogueExportError) {
        setExportFailed(true);
      } else if (!(error instanceof CatalogueStorageError)) {
        throw error;
      }
    } finally {
      setExporting(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl p-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-mono text-3xl font-bold text-stone-900">Booshelf catalogue</h1>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/add"
            className="rounded-sm border border-stone-700 bg-white px-4 py-2 font-mono text-sm font-semibold text-stone-900 hover:bg-amber-50"
          >
            Add receipts
          </Link>
          <Link
            href="/ask"
            className="rounded-sm border border-stone-700 bg-white px-4 py-2 font-mono text-sm font-semibold text-stone-900 hover:bg-amber-50"
          >
            Ask the librarian
          </Link>
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting || !catalogue}
            className="rounded-sm border border-stone-700 bg-white px-4 py-2 font-mono text-sm font-semibold text-stone-900 hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {exporting ? "Exporting…" : "Export ZIP"}
          </button>
        </div>
      </header>

      {storageError && (
        <div
          role="alert"
          className="mb-4 flex items-start justify-between gap-3 rounded-sm border border-red-700 bg-red-50 p-3 font-mono text-sm text-red-900"
        >
          <span>
            Your changes couldn&apos;t be saved — try again or check browser storage settings.
          </span>
          <button
            type="button"
            onClick={dismissStorageError}
            aria-label="Dismiss storage error"
            className="font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {exportFailed && (
        <div
          role="alert"
          className="mb-4 flex items-start justify-between gap-3 rounded-sm border border-red-700 bg-red-50 p-3 font-mono text-sm text-red-900"
        >
          <span>The export failed. No file was downloaded.</span>
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="font-semibold underline disabled:opacity-50"
          >
            Retry export
          </button>
        </div>
      )}

      {loading && !catalogue ? (
        <p className="font-mono text-stone-700">Loading the drawer…</p>
      ) : catalogue ? (
        <CardDrawer catalogue={catalogue} />
      ) : (
        <p className="font-mono text-stone-700">The catalogue could not be loaded.</p>
      )}
    </main>
  );
}
