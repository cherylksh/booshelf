"use client";

import { useId, useState, type FormEvent } from "react";
import type { Catalogue } from "../lib/catalogue/types";
import { CategoryPicker } from "./CategoryPicker";
import type { ManualEntryInput } from "../lib/receipt-import/filing";
import { isValidQuantity } from "../lib/receipt-import/quantity";

const EMPTY_CATALOGUE: Catalogue = { items: [], products: {}, sources: {} };

export interface ManualEntryFormProps {
  /** Source of category options; null while the catalogue is still loading. */
  catalogue: Catalogue | null;
  /**
   * Called with a validated entry. The parent files it (for example through
   * `fileManualEntry`) and may reject with a message, which the form shows.
   */
  onSubmit: (input: ManualEntryInput) => Promise<unknown> | void;
  onCancel?: () => void;
}

interface Errors {
  name?: string;
  category?: string;
  quantity?: string;
}

/**
 * Hand entry of one item from a saved receipt. Validates before calling
 * `onSubmit` and shows one message per invalid field.
 *
 * Requirements: 10.1, 10.4
 */
export function ManualEntryForm({ catalogue, onSubmit, onCancel }: ManualEntryFormProps) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [ownerLabel, setOwnerLabel] = useState<"personal" | "shared">("personal");
  const [location, setLocation] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const next: Errors = {};
    if (name.trim() === "") next.name = "Product name is required.";
    if (category.trim() === "") next.category = "Category is required.";
    const qty = quantity.trim() === "" ? NaN : Number(quantity);
    if (!isValidQuantity(qty)) next.quantity = "Quantity must be a whole number of 1 or more.";
    setErrors(next);
    setSubmitError(null);
    if (Object.keys(next).length > 0) return;

    const entry: ManualEntryInput = {
      name: name.trim(),
      category: category.trim(),
      quantity: qty,
      ownerLabel,
    };
    if (location.trim() !== "") entry.location = location.trim();

    setBusy(true);
    try {
      await onSubmit(entry);
    } catch (err) {
      setSubmitError(err instanceof Error && err.message ? err.message : "The item could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  const field = (key: keyof Errors) => ({
    "aria-invalid": errors[key] ? (true as const) : undefined,
    "aria-describedby": errors[key] ? `${id}-${key}-error` : undefined,
  });
  const message = (key: keyof Errors) =>
    errors[key] ? (
      <span id={`${id}-${key}-error`} role="alert" className="mt-1 block text-sm text-red-800">
        {errors[key]}
      </span>
    ) : null;
  const inputClass = "w-full rounded-[3px] border border-cat-field bg-[#fffcf3] p-2 text-cat-ink";

  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      aria-label="Enter an item by hand"
      className="space-y-3 rounded-[4px] border border-cat-line bg-cat-card p-6 font-typewriter text-sm text-cat-ink"
    >
      <label className="block text-cat-muted">
        <span className="mb-1 block text-xs font-bold uppercase">Product name</span>
        <input type="text" value={name} onChange={(e) => setName(e.target.value)} className={inputClass} {...field("name")} />
        {message("name")}
      </label>
      <div className="block text-cat-muted">
        <label htmlFor={`${id}-category`} className="mb-1 block text-xs font-bold uppercase">
          Category
        </label>
        <CategoryPicker
          id={`${id}-category`}
          catalogue={catalogue ?? EMPTY_CATALOGUE}
          value={category}
          onChange={setCategory}
          error={errors.category}
        />
      </div>
      <label className="block text-cat-muted">
        <span className="mb-1 block text-xs font-bold uppercase">Quantity</span>
        <input
          type="number"
          min={1}
          step={1}
          value={quantity}
          onChange={(e) => setQuantity(e.target.value)}
          className={inputClass}
          {...field("quantity")}
        />
        {message("quantity")}
      </label>
      <label className="block text-cat-muted">
        <span className="mb-1 block text-xs font-bold uppercase">Owner</span>
        <select
          value={ownerLabel}
          onChange={(e) => setOwnerLabel(e.target.value === "shared" ? "shared" : "personal")}
          className={inputClass}
        >
          <option value="personal">Personal</option>
          <option value="shared">Shared</option>
        </select>
      </label>
      <label className="block text-cat-muted">
        <span className="mb-1 block text-xs font-bold uppercase">Location (optional)</span>
        <input type="text" value={location} onChange={(e) => setLocation(e.target.value)} className={inputClass} />
      </label>
      {submitError ? (
        <p role="alert" className="text-sm text-red-800">
          {submitError}
        </p>
      ) : null}
      <div className="flex justify-start gap-2">
        {onCancel ? (
          <button type="button" onClick={onCancel} className="rounded-[3px] border border-cat-field bg-cat-card px-4 py-[10px] text-[13px] font-bold text-cat-ink">
            Cancel
          </button>
        ) : null}
        <button
          type="submit"
          disabled={busy}
          className="rounded-[3px] border border-cat-green bg-cat-green px-4 py-[10px] text-[13px] font-bold text-[#fff9eb] disabled:opacity-60"
        >
          {busy ? "Saving…" : "Add item"}
        </button>
      </div>
    </form>
  );
}
