"use client";

import Link from "next/link";
import { useState } from "react";
import { CardDrawer } from "../../components/CardDrawer";
import { SiteFooter } from "../../components/SiteFooter";
import { SiteNav } from "../../components/SiteNav";
import { CatalogueExportError, CatalogueStorageError } from "../../lib/catalogue/types";
import { useCatalogue } from "../../lib/catalogue/useCatalogue";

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

  const buttonBase =
    "rounded-[4px] border px-[18px] py-[13px] text-sm font-bold leading-[1.4] focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green focus-visible:ring-offset-2 focus-visible:ring-offset-cat-page";
  const secondary = `${buttonBase} border-cat-field bg-cat-card text-cat-ink hover:bg-white`;
  const actions = (
    <>
      <Link
        href="/add"
        className={`${buttonBase} border-cat-green bg-cat-green text-[#fff9eb] hover:bg-[#3a5d4d]`}
      >
        Add receipts
      </Link>
      <Link href="/" className={secondary}>
        Ask the librarian
      </Link>
      <button
        type="button"
        onClick={handleExport}
        disabled={exporting || !catalogue}
        className={`${secondary} disabled:cursor-not-allowed disabled:opacity-50`}
      >
        {exporting ? "Exporting…" : "Export ZIP"}
      </button>
    </>
  );

  return (
    <div className="flex min-h-screen flex-col bg-cat-page text-cat-ink">
      <SiteNav />
      <main className="flex flex-1 flex-col gap-7 px-6 pb-8 pt-10 md:px-14">
        <header className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex flex-col gap-[6px] leading-[1.4]">
            <p className="font-typewriter text-xs font-bold text-cat-muted">YOUR HOUSEHOLD, CATALOGUED</p>
            <h1 className="font-display text-4xl font-normal text-cat-ink">Good things, already here.</h1>
            <p className="text-[15px] text-cat-muted">Find it. Care for it. Put it to use.</p>
          </div>
          <div className="flex flex-col gap-[5px] leading-[1.4] md:text-right">
            <p className="font-typewriter text-xs font-bold text-cat-muted">EST. 2026</p>
            <p className="font-display text-[15px] text-cat-ink">The household collection</p>
          </div>
        </header>
        {storageError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-3 rounded-sm border border-red-700 bg-red-50 p-3 font-typewriter text-sm text-red-900"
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
            className="flex items-start justify-between gap-3 rounded-sm border border-red-700 bg-red-50 p-3 font-typewriter text-sm text-red-900"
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
          <>
            <div className="flex flex-wrap gap-3">{actions}</div>
            <p className="font-typewriter text-cat-muted">Loading the drawer…</p>
          </>
        ) : catalogue ? (
          <CardDrawer catalogue={catalogue} actions={actions} />
        ) : (
          <>
            <div className="flex flex-wrap gap-3">{actions}</div>
            <p className="font-typewriter text-cat-muted">The catalogue could not be loaded.</p>
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
