"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  OwnerLabelSchema,
  StatusSchema,
  type EditableField,
  type ItemUnit,
  type OwnerLabel,
  type Status,
} from "../lib/catalogue/types";

export const FIELD_LABEL: Record<EditableField, string> = {
  ownerLabel: "Owner",
  condition: "Condition",
  location: "Location",
  status: "Status",
};

const OWNER_OPTIONS: ReadonlyArray<{ value: OwnerLabel; label: string }> = [
  { value: "personal", label: "Personal" },
  { value: "shared", label: "Shared" },
];

const STATUS_OPTIONS: ReadonlyArray<{ value: Status; label: string }> = [
  { value: "owned", label: "Owned" },
  { value: "lent-out", label: "Lent out" },
  { value: "broken", label: "Broken" },
  { value: "gone", label: "Gone" },
];

/** Human-readable form of a stored value, used in the before/after step. */
export function displayValue(field: EditableField, value: string | undefined): string {
  if (value === undefined || value === "") return "Not recorded";
  if (field === "ownerLabel") return OWNER_OPTIONS.find((o) => o.value === value)?.label ?? value;
  if (field === "status") return STATUS_OPTIONS.find((o) => o.value === value)?.label ?? value;
  return value;
}

function currentValue(item: ItemUnit, field: EditableField): string | undefined {
  return item[field]?.value;
}

/** Returns an error message, or null when `raw` is a valid value for `field`. */
function validate(field: EditableField, raw: string): string | null {
  if (field === "ownerLabel") {
    return OwnerLabelSchema.safeParse(raw).success ? null : "Choose Personal or Shared.";
  }
  if (field === "status") {
    return StatusSchema.safeParse(raw).success ? null : "Choose Owned, Lent out, Broken or Gone.";
  }
  if (raw.trim().length === 0) return `Enter a ${FIELD_LABEL[field].toLowerCase()}.`;
  return null;
}

export interface EditModalProps {
  item: ItemUnit;
  field: EditableField;
  /** Called only after the user confirms. Resolves when the store has saved. */
  onConfirm: (field: EditableField, newValue: string) => Promise<unknown>;
  /** Called on cancel, and after a successful save. Never calls the store. */
  onClose: () => void;
}

/**
 * Confirmation-gated edit of one field (owner label, condition, location or
 * status). Step 1 collects the new value; step 2 shows before and after and
 * only then calls `onConfirm`. Cancelling at either step calls `onClose` only.
 * Input is disabled from the confirm click until the store resolves.
 *
 * Requirements: 4.1, 4.2, 4.3, 4.4, 4.6, 5.2, 6.2
 */
export function EditModal({ item, field, onConfirm, onClose }: EditModalProps) {
  const before = currentValue(item, field);
  const [draft, setDraft] = useState<string>(before ?? (field === "ownerLabel" ? "personal" : field === "status" ? "owned" : ""));
  const [step, setStep] = useState<"edit" | "confirm">("edit");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const errorId = useId();
  const firstFocus = useRef<HTMLInputElement | HTMLSelectElement | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    firstFocus.current?.focus();
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !busy) onClose();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const label = FIELD_LABEL[field];
  const value = field === "condition" || field === "location" ? draft.trim() : draft;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const problem = validate(field, draft);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setStep("confirm");
  }

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(field, value);
      if (mounted.current) onClose();
    } catch (err) {
      if (!mounted.current) return;
      setError(err instanceof Error && err.message ? err.message : "The change could not be saved.");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#302a23]/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="w-full max-w-md rounded-[3px] border border-cat-edge bg-cat-card px-6 pb-6 pt-[22px] text-cat-ink shadow-[0_8px_24px_rgba(38,20,10,0.3)]"
      >
        <h2 id={titleId} className="mb-4 border-b border-cat-rule pb-3 font-display text-[23px] font-normal leading-[1.4] text-cat-ink">
          {step === "edit" ? `Edit ${label.toLowerCase()}` : `Confirm ${label.toLowerCase()} change`}
        </h2>

        {step === "edit" ? (
          <form onSubmit={submit} noValidate>
            <fieldset disabled={busy} className="space-y-3">
              <label className="block">
                <span className="mb-2 block font-typewriter text-xs font-bold uppercase text-cat-muted">{label}</span>
                {field === "ownerLabel" || field === "status" ? (
                  <select
                    ref={(el) => {
                      firstFocus.current = el;
                    }}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    className="w-full rounded-[4px] border border-cat-field bg-white px-[14px] py-[10px] text-[15px] text-cat-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
                  >
                    {(field === "ownerLabel" ? OWNER_OPTIONS : STATUS_OPTIONS).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    ref={(el) => {
                      firstFocus.current = el;
                    }}
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error ? errorId : undefined}
                    className="w-full rounded-[4px] border border-cat-field bg-white px-[14px] py-[10px] text-[15px] text-cat-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
                  />
                )}
              </label>
              {error ? (
                <p id={errorId} role="alert" className="text-sm text-[#833a2d]">
                  {error}
                </p>
              ) : null}
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={onClose} className="rounded-[4px] border border-cat-field bg-cat-card px-[18px] py-[10px] text-sm font-bold text-cat-ink hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green">
                  Cancel
                </button>
                <button type="submit" className="rounded-[4px] border border-cat-green bg-cat-green px-[18px] py-[10px] text-sm font-bold text-[#fff9eb] hover:bg-[#3a5d4d] focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green focus-visible:ring-offset-2">
                  Review change
                </button>
              </div>
            </fieldset>
          </form>
        ) : (
          <fieldset disabled={busy} className="space-y-3">
            <dl className="space-y-2 text-[15px]">
              <div className="flex gap-3">
                <dt className="w-16 font-typewriter text-xs font-bold uppercase leading-[1.6] text-cat-muted">Before</dt>
                <dd data-testid="edit-before" className="text-cat-ink">
                  {displayValue(field, before)}
                </dd>
              </div>
              <div className="flex gap-3">
                <dt className="w-16 font-typewriter text-xs font-bold uppercase leading-[1.6] text-cat-muted">After</dt>
                <dd data-testid="edit-after" className="font-bold text-cat-ink">
                  {displayValue(field, value)}
                </dd>
              </div>
            </dl>
            <p className="font-typewriter text-xs text-cat-muted">Saving marks this fact as confirmed.</p>
            {error ? (
              <p role="alert" className="text-sm text-[#833a2d]">
                {error}
              </p>
            ) : null}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep("edit");
                }}
                className="rounded-[4px] border border-cat-field bg-cat-card px-[18px] py-[10px] text-sm font-bold text-cat-ink hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
              >
                Back
              </button>
              <button type="button" onClick={onClose} className="rounded-[4px] border border-cat-field bg-cat-card px-[18px] py-[10px] text-sm font-bold text-cat-ink hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void confirm()}
                className="rounded-[4px] border border-cat-green bg-cat-green px-[18px] py-[10px] text-sm font-bold text-[#fff9eb] hover:bg-[#3a5d4d] focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green focus-visible:ring-offset-2"
              >
                {busy ? "Saving…" : "Confirm"}
              </button>
            </div>
          </fieldset>
        )}
      </div>
    </div>
  );
}
