"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type ReactNode } from "react";
import { CallNumber } from "../../../components/CallNumber";
import { EditModal } from "../../../components/EditModal";
import { StatusBadge } from "../../../components/IndexCard";
import { useCatalogue } from "../../../lib/catalogue/useCatalogue";
import type { EditableField, Fact, Provenance, Source } from "../../../lib/catalogue/types";

const PROVENANCE_LABEL: Record<Provenance, string> = {
  extracted: "Extracted from receipt",
  inferred: "Inferred",
  confirmed: "Confirmed",
};

function ProvenanceLabel({ provenance }: { provenance: Provenance }) {
  return (
    <span className="ml-2 rounded border border-stone-500 px-1.5 py-0.5 font-mono text-xs text-stone-700">
      {PROVENANCE_LABEL[provenance]}
    </span>
  );
}

function DataIssue({ what }: { what: string }) {
  return (
    <span role="alert" className="font-mono text-sm italic text-red-800">
      Data issue: {what} could not be found.
    </span>
  );
}

/** One labelled row. `editSlot` is where the Edit_Modal entry point goes (task 8.4). */
function FactRow({
  field,
  label,
  fact,
  onEdit,
  children,
}: {
  field: string;
  label: string;
  fact?: Fact<unknown>;
  onEdit?: () => void;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 border-b border-dotted border-stone-400 py-2" data-field={field}>
      <dt className="w-32 shrink-0 font-mono text-xs uppercase tracking-wide text-stone-600">{label}</dt>
      <dd className="flex flex-wrap items-baseline font-mono text-stone-900">
        <span>{children}</span>
        {fact ? <ProvenanceLabel provenance={fact.provenance} /> : null}
        <span data-edit-slot={field}>
          {onEdit ? (
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Edit ${label.toLowerCase()}`}
              className="ml-2 font-mono text-xs text-blue-900 underline"
            >
              Edit
            </button>
          ) : null}
        </span>
      </dd>
    </div>
  );
}

function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : null;
  } catch {
    return null;
  }
}

function linkLabel(url: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "") + (u.pathname === "/" ? "" : u.pathname);
  } catch {
    return url;
  }
}

function SourceReference({ source }: { source: Source }) {
  const [open, setOpen] = useState(false);
  const typeLabel =
    source.type === "manual-entry" ? "Manual entry" : source.type === "sample-data" ? "Sample data" : "Receipt";
  const body =
    source.type === "manual-entry"
      ? "Added by hand"
      : source.text && source.text.length > 0
        ? source.text
        : "No source text was saved.";
  return (
    <li className="py-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="font-mono text-sm text-blue-900 underline"
      >
        {typeLabel} {source.sourceId} ({new Date(source.createdAt).toLocaleDateString()})
      </button>
      {open ? (
        <pre className="mt-1 whitespace-pre-wrap border border-stone-400 bg-white p-2 font-mono text-xs text-stone-900">
          {body}
        </pre>
      ) : null}
    </li>
  );
}

export default function ItemDetailPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(String(params?.id ?? ""));
  const { catalogue, loading, storageError, dismissStorageError, confirmEdit } = useCatalogue();
  const [editing, setEditing] = useState<EditableField | null>(null);

  const back = (
    <Link href="/" className="font-mono text-sm text-blue-900 underline">
      ← Back to drawer
    </Link>
  );

  if (loading && !catalogue) {
    return <main className="mx-auto max-w-2xl p-6 font-mono">Loading…</main>;
  }

  const item = catalogue?.items.find((i) => i.itemId === id);
  if (!catalogue || !item) {
    return (
      <main className="mx-auto max-w-2xl space-y-4 p-6 font-mono">
        {back}
        {storageError ? <p role="alert">Your catalogue couldn't be loaded.</p> : <p>No item with this ID exists.</p>}
      </main>
    );
  }

  const product = catalogue.products[item.productId];

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-6">
      {back}
      {storageError ? (
        <div role="alert" className="flex items-center justify-between border border-red-700 bg-red-50 p-2 font-mono text-sm">
          <span>Your changes couldn't be saved — try again or check browser storage settings.</span>
          <button type="button" onClick={dismissStorageError} className="underline">
            Dismiss
          </button>
        </div>
      ) : null}

      <article className="rounded-sm border border-stone-400 bg-amber-50 shadow-md">
        <header className="flex items-start justify-between border-b-2 border-red-700 px-4 pb-2 pt-3">
          <h1 className="font-mono text-xl font-bold text-stone-900">
            {product ? product.name.value : "Unknown product"}
          </h1>
          <CallNumber value={item.callNumber} />
        </header>

        <div className="px-4 py-3">
          <h2 className="font-mono text-sm font-bold uppercase text-stone-700">Item</h2>
          <dl>
            <FactRow field="status" label="Status" fact={item.status} onEdit={() => setEditing("status")}>
              <StatusBadge status={item.status.value} />
            </FactRow>
            <FactRow field="ownerLabel" label="Owner" fact={item.ownerLabel} onEdit={() => setEditing("ownerLabel")}>
              {item.ownerLabel.value === "shared" ? "Shared" : "Personal"}
            </FactRow>
            {/* Condition and location are optional; keep a row when absent so they can still be set. */}
            <FactRow field="condition" label="Condition" fact={item.condition} onEdit={() => setEditing("condition")}>
              {item.condition ? item.condition.value : <em className="text-stone-500">Not recorded</em>}
            </FactRow>
            <FactRow field="location" label="Location" fact={item.location} onEdit={() => setEditing("location")}>
              {item.location ? item.location.value : <em className="text-stone-500">Not recorded</em>}
            </FactRow>
          </dl>

          <h2 className="mt-4 font-mono text-sm font-bold uppercase text-stone-700">Product</h2>
          {product ? (
            <dl>
              <FactRow field="productName" label="Name" fact={product.name}>
                {product.name.value}
              </FactRow>
              <FactRow field="category" label="Category" fact={product.category}>
                {product.category.value}
              </FactRow>
              <FactRow field="keywords" label="Keywords" fact={product.keywords}>
                {product.keywords.value.length > 0 ? product.keywords.value.join(", ") : "None"}
              </FactRow>
            </dl>
          ) : (
            <p>
              <DataIssue what="This item's product" />
            </p>
          )}

          <h2 className="mt-4 font-mono text-sm font-bold uppercase text-stone-700">Care links</h2>
          {!product ? (
            <p>
              <DataIssue what="Care information (product)" />
            </p>
          ) : product.careLinks.length === 0 ? (
            <p className="font-mono text-sm italic text-stone-600">No care information is available for this product.</p>
          ) : (
            <ul className="list-disc pl-5 font-mono text-sm">
              {product.careLinks.map((link, i) => {
                const href = safeHref(link.value);
                return (
                  <li key={`${link.value}-${i}`}>
                    {href ? (
                      <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-900 underline">
                        Care guide: {linkLabel(href)}
                      </a>
                    ) : (
                      <span>{link.value} (not a valid link)</span>
                    )}
                    <ProvenanceLabel provenance={link.provenance} />
                  </li>
                );
              })}
            </ul>
          )}

          <h2 className="mt-4 font-mono text-sm font-bold uppercase text-stone-700">Sources</h2>
          <ul>
            {item.sourceIds.map((sid) => {
              const source = catalogue.sources[sid];
              return source ? (
                <SourceReference key={sid} source={source} />
              ) : (
                <li key={sid} className="py-1">
                  <DataIssue what={`Source ${sid}`} />
                </li>
              );
            })}
          </ul>
        </div>
      </article>

      {editing ? (
        <EditModal
          key={editing}
          item={item}
          field={editing}
          onConfirm={(field, newValue) => confirmEdit(item.itemId, field, newValue)}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </main>
  );
}
