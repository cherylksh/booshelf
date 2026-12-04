"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { CallNumber } from "../../../components/CallNumber";
import { EditModal } from "../../../components/EditModal";
import { StatusBadge } from "../../../components/IndexCard";
import { SiteFooter } from "../../../components/SiteFooter";
import { SiteNav } from "../../../components/SiteNav";
import { useCatalogue } from "../../../lib/catalogue/useCatalogue";
import type { EditableField, Fact, Provenance, Source } from "../../../lib/catalogue/types";

const PROVENANCE_LABEL: Record<Provenance, string> = {
  extracted: "Extracted from receipt",
  inferred: "Inferred",
  confirmed: "Confirmed",
};

function ProvenanceLabel({ provenance }: { provenance: Provenance }) {
  return (
    <span
      className={`shrink-0 whitespace-nowrap rounded-[2px] px-2 py-[3px] font-typewriter text-[11px] font-bold leading-[1.4] ${
        provenance === "confirmed" ? "bg-[#e3e9db] text-cat-green" : "bg-[#eee7d7] text-cat-muted"
      }`}
    >
      {PROVENANCE_LABEL[provenance]}
    </span>
  );
}

function DataIssue({ what }: { what: string }) {
  return (
    <span role="alert" className="text-sm italic text-[#833a2d]">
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
    <div
      className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-cat-line py-[13px]"
      data-field={field}
    >
      <dt className="w-32 shrink-0 font-typewriter text-xs font-bold uppercase leading-[1.4] text-cat-muted">
        {label}
      </dt>
      <dd className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-3 text-[15px] leading-[1.4] text-cat-ink">
        <span className="mr-auto">{children}</span>
        {fact ? <ProvenanceLabel provenance={fact.provenance} /> : null}
        <span data-edit-slot={field} className="empty:hidden">
          {onEdit ? (
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Edit ${label.toLowerCase()}`}
              className="rounded-[4px] border border-cat-field bg-cat-card px-3 py-1 text-xs font-bold text-cat-ink hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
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
  const isSample = source.type === "sample-data";
  const typeLabel =
    source.type === "manual-entry" ? "Manual entry" : isSample ? "Sample receipt" : "Receipt";
  const body =
    source.type === "manual-entry"
      ? "Added by hand"
      : source.text && source.text.length > 0
        ? source.text
        : "No source text was saved.";
  return (
    <li className="flex flex-col items-start gap-[10px]">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-display text-[17px] leading-[1.4] text-cat-ink">{typeLabel}</p>
        {isSample ? (
          <span className="rounded-[2px] bg-[#ece2cb] px-2 py-[3px] font-typewriter text-[11px] font-bold leading-[1.4] text-[#68501e]">
            Sample data · not a real receipt
          </span>
        ) : null}
      </div>
      <p className="font-typewriter text-xs leading-[1.4] text-cat-muted">
        {source.sourceId} · {new Date(source.createdAt).toLocaleDateString()}
      </p>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="rounded-[4px] border border-cat-field bg-cat-card px-[18px] py-3 text-left text-sm font-bold leading-[1.4] text-cat-ink hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
      >
        {open ? "Hide" : "View"} {typeLabel.toLowerCase()}
      </button>
      {open ? (
        <pre className="w-full overflow-x-auto whitespace-pre rounded-[3px] border border-dashed border-cat-field bg-cat-card p-3 font-typewriter text-xs leading-[1.4] text-cat-ink">
          {body}
        </pre>
      ) : null}
    </li>
  );
}

/** Page frame shared by every state of this screen: nav, content column, footer. */
function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-cat-page text-cat-ink">
      <SiteNav />
      <main className="flex flex-1 flex-col gap-7 px-6 pb-8 pt-10 md:px-14">{children}</main>
      <SiteFooter />
    </div>
  );
}

export default function ItemDetailPage() {
  const params = useParams<{ id: string }>();
  const id = decodeURIComponent(String(params?.id ?? ""));
  const { catalogue, loading, storageError, dismissStorageError, confirmEdit, removeItem } = useCatalogue();
  const router = useRouter();
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  async function handleDelete(itemId: string) {
    setDeleting(true);
    try {
      await removeItem(itemId);
      router.push("/drawer");
    } catch {
      // Storage failures show in the banner above; keep the item and the prompt.
      setDeleting(false);
    }
  }
  const [editing, setEditing] = useState<EditableField | null>(null);

  const back = (
    <Link
      href="/drawer"
      className="whitespace-pre text-[13px] font-bold leading-[1.4] text-cat-green hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
    >
      ←  Back to drawer
    </Link>
  );

  if (loading && !catalogue) {
    return (
      <Shell>
        <p className="font-typewriter text-cat-muted">Loading…</p>
      </Shell>
    );
  }

  const item = catalogue?.items.find((i) => i.itemId === id);
  if (!catalogue || !item) {
    return (
      <Shell>
        {back}
        {storageError ? (
          <p role="alert" className="font-typewriter text-cat-muted">
            Your catalogue couldn't be loaded.
          </p>
        ) : (
          <p className="font-typewriter text-cat-muted">No item with this ID exists.</p>
        )}
      </Shell>
    );
  }

  const product = catalogue.products[item.productId];

  const h2 = "font-typewriter text-xs font-bold uppercase leading-[1.4] text-cat-muted";

  return (
    <Shell>
      <div className="flex flex-wrap items-start gap-3">
        {back}
        <p className="whitespace-pre font-typewriter text-[13px] leading-[1.4] text-cat-muted">
          {`/   ${product ? product.category.value : "Unknown category"}   /   ${item.callNumber}`}
        </p>
      </div>
      {storageError ? (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-sm border border-red-700 bg-red-50 p-3 font-typewriter text-sm text-red-900"
        >
          <span>Your changes couldn't be saved — try again or check browser storage settings.</span>
          <button type="button" onClick={dismissStorageError} className="font-semibold underline">
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="relative overflow-hidden rounded-lg border-[3px] border-cat-wood bg-linear-to-b from-[#724b34] via-[#93684a] to-[#775038] p-4 shadow-[inset_0_5px_12px_rgba(36,18,8,0.24)] md:p-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/figma/wood-grain.svg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full max-w-none object-cover"
        />
        <article className="relative flex flex-col gap-[22px] rounded-[3px] bg-cat-card px-5 pb-6 pt-[26px] shadow-[0_4px_5px_rgba(38,20,10,0.2)] md:px-8">
          <div className="flex flex-wrap items-center gap-4">
            <p className="flex-1 whitespace-pre font-typewriter text-sm font-bold leading-[1.4] text-cat-ink">
              <CallNumber value={item.callNumber} className="tracking-normal" />
              {product ? `   /   ${product.category.value.toUpperCase()}` : null}
            </p>
            <div className="flex flex-wrap items-center gap-3" data-field="status">
              <span className="sr-only">Status</span>
              <StatusBadge status={item.status.value} />
              <ProvenanceLabel provenance={item.status.provenance} />
              <span data-edit-slot="status">
                <button
                  type="button"
                  onClick={() => setEditing("status")}
                  aria-label="Edit status"
                  className="rounded-[4px] border border-cat-field bg-cat-card px-3 py-1 text-xs font-bold text-cat-ink hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
                >
                  Edit
                </button>
              </span>
            </div>
          </div>
          <div aria-hidden="true" className="h-px w-full bg-cat-rule" />
          <h1 className="font-display text-[34px] font-normal leading-[1.4] text-cat-ink">
            {product ? product.name.value : "Unknown product"}
          </h1>

          <div className="flex flex-col gap-10 lg:flex-row lg:items-start">
            <div className="flex min-w-0 flex-1 flex-col gap-6">
              <section className="flex flex-col">
                <h2 className={h2}>Item</h2>
                <dl>
                  <FactRow field="ownerLabel" label="Owner" fact={item.ownerLabel} onEdit={() => setEditing("ownerLabel")}>
                    {item.ownerLabel.value === "shared" ? "Shared" : "Personal"}
                  </FactRow>
                  {/* Condition and location are optional; keep a row when absent so they can still be set. */}
                  <FactRow field="condition" label="Condition" fact={item.condition} onEdit={() => setEditing("condition")}>
                    {item.condition ? item.condition.value : <em className="text-cat-muted">Not recorded</em>}
                  </FactRow>
                  <FactRow field="location" label="Location" fact={item.location} onEdit={() => setEditing("location")}>
                    {item.location ? item.location.value : <em className="text-cat-muted">Not recorded</em>}
                  </FactRow>
                </dl>
              </section>

              <section className="flex flex-col">
                <h2 className={h2}>Product</h2>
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
                  <p className="py-[13px]">
                    <DataIssue what="This item's product" />
                  </p>
                )}
              </section>
            </div>

            <aside className="flex w-full flex-col gap-[22px] lg:w-[340px] lg:shrink-0">
              <section className="flex flex-col gap-3">
                <h2 className={h2}>Care links</h2>
                {!product ? (
                  <p>
                    <DataIssue what="Care information (product)" />
                  </p>
                ) : product.careLinks.length === 0 ? (
                  <p className="text-sm italic text-cat-muted">No care information is available for this product.</p>
                ) : (
                  <ul className="flex flex-col gap-3">
                    {product.careLinks.map((link, i) => {
                      const href = safeHref(link.value);
                      return (
                        <li key={`${link.value}-${i}`} className="flex flex-wrap items-center gap-2">
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="[overflow-wrap:anywhere] text-sm font-bold leading-[1.4] text-cat-green underline focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
                            >
                              Care guide: {linkLabel(href)}
                              <span aria-hidden="true">  ↗</span>
                            </a>
                          ) : (
                            <span className="text-sm text-cat-ink">{link.value} (not a valid link)</span>
                          )}
                          <ProvenanceLabel provenance={link.provenance} />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
              <div aria-hidden="true" className="h-px w-full bg-cat-line" />
              <section className="flex flex-col gap-[10px] bg-[#eee7d7] p-[18px]">
                <h2 className={h2}>Sources</h2>
                <ul className="flex flex-col gap-4">
                  {item.sourceIds.map((sid) => {
                    const source = catalogue.sources[sid];
                    return source ? (
                      <SourceReference key={sid} source={source} />
                    ) : (
                      <li key={sid}>
                        <DataIssue what={`Source ${sid}`} />
                      </li>
                    );
                  })}
                </ul>
              </section>
            </aside>
          </div>
          <div aria-hidden="true" className="h-px w-full bg-cat-line" />
          {confirmingDelete ? (
            <div role="alertdialog" aria-label="Confirm delete" className="flex flex-col items-start gap-3 rounded-[3px] border border-red-700 p-4 text-sm">
              <p>
                Delete {product ? product.name.value : "this item"} ({item.callNumber}) from your catalogue? This cannot be undone.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void handleDelete(item.itemId)}
                  className="rounded-[4px] border border-red-800 bg-red-800 px-4 py-[10px] text-[13px] font-bold text-white disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
                >
                  {deleting ? "Deleting…" : "Yes, delete"}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmingDelete(false)}
                  className="rounded-[4px] border border-cat-field bg-cat-card px-4 py-[10px] text-[13px] font-bold text-cat-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
                >
                  Keep it
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="self-start rounded-[4px] border border-red-800 bg-cat-card px-4 py-[10px] text-[13px] font-bold text-red-800 hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
            >
              Delete item
            </button>
          )}
        </article>
      </div>

      {editing ? (
        <EditModal
          key={editing}
          item={item}
          field={editing}
          onConfirm={(field, newValue) => confirmEdit(item.itemId, field, newValue)}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Shell>
  );
}
