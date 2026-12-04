"use client";

import { useEffect, useId, useMemo, useState, type KeyboardEvent } from "react";
import type { Catalogue } from "../lib/catalogue/types";
import {
  categoryOptions,
  normalizeCategoryName,
  type CategoryOption,
} from "../lib/receipt-import/category-options";

export interface CategoryPickerProps {
  catalogue: Catalogue;
  /** The selected category; "" when none. */
  value: string;
  onChange: (category: string) => void;
  /** Validation message, shown under the input. */
  error?: string;
  /** Id for the input, so a <label htmlFor> can name it. */
  id?: string;
  disabled?: boolean;
}

interface Row {
  option: CategoryOption;
  isCreate: boolean;
}

const EMPTY: Catalogue = { items: [], products: {}, sources: {} };

/**
 * Notion-style combobox for choosing or creating a category. Lists existing and
 * starter categories, filters as you type, offers `Create "<text>"` when nothing
 * matches, and previews the call-number prefix of the highlighted or selected one.
 *
 * Requirements: 13.1, 13.2, 13.3, 13.5, 13.6, 13.7, 13.8
 */
export function CategoryPicker({ catalogue, value, onChange, error, id, disabled = false }: CategoryPickerProps) {
  const autoId = useId();
  const inputId = id ?? `${autoId}-input`;
  const listId = `${autoId}-list`;
  const errorId = `${autoId}-error`;
  const optionId = (i: number) => `${autoId}-option-${i}`;

  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value);
  const [active, setActive] = useState(0);

  // Follow external changes (for example a rejected edit) while the list is closed.
  useEffect(() => {
    if (!open) setText(value);
  }, [value, open]);

  const result = useMemo(() => categoryOptions(catalogue ?? EMPTY, text), [catalogue, text]);
  const rows: Row[] = useMemo(() => {
    const list: Row[] = result.options.map((option) => ({ option, isCreate: false }));
    if (result.create) list.push({ option: result.create, isCreate: true });
    return list;
  }, [result]);

  const activeIndex = rows.length === 0 ? -1 : Math.min(active, rows.length - 1);

  // Prefix for the highlighted option while open, otherwise for the selected value.
  const selectedCode = useMemo(() => {
    const trimmed = normalizeCategoryName(value);
    if (trimmed === "") return null;
    const r = categoryOptions(catalogue ?? EMPTY, trimmed);
    const hit = r.options.find((o) => o.name.toLowerCase() === trimmed.toLowerCase());
    return (hit ?? r.create)?.code ?? null;
  }, [catalogue, value]);
  const shownCode = open ? (activeIndex >= 0 ? rows[activeIndex].option.code : null) : selectedCode;

  function choose(name: string) {
    setText(name);
    setOpen(false);
    setActive(0);
    if (name !== value) onChange(name);
  }

  /** Free typing that matches an existing category in another case selects the existing one. */
  function commitTyped() {
    const trimmed = normalizeCategoryName(text);
    const match = result.options.find((o) => o.name.toLowerCase() === trimmed.toLowerCase());
    if (match) choose(match.name);
    else {
      setText(value);
      setOpen(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) setOpen(true);
      else if (rows.length > 0) setActive((activeIndex + 1) % rows.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) setOpen(true);
      else if (rows.length > 0) setActive((activeIndex - 1 + rows.length) % rows.length);
    } else if (e.key === "Enter") {
      if (open) {
        e.preventDefault();
        if (activeIndex >= 0) choose(rows[activeIndex].option.name);
      }
    } else if (e.key === "Escape") {
      if (open) {
        e.preventDefault();
        setText(value);
        setOpen(false);
      }
    }
  }

  return (
    <div className="relative">
      <input
        id={inputId}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        disabled={disabled}
        value={text}
        placeholder="Choose or type a category"
        onFocus={() => setOpen(true)}
        onBlur={commitTyped}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        className="w-full rounded-[3px] border border-cat-field bg-[#fffcf3] p-2 text-cat-ink"
      />
      {shownCode ? (
        <span data-testid="category-code" className="mt-1 block text-xs text-cat-muted">
          Call number prefix: {shownCode}
        </span>
      ) : null}
      <ul
        id={listId}
        role="listbox"
        aria-label="Categories"
        hidden={!open}
        className="absolute z-10 mt-1 max-h-48 w-full overflow-auto border border-cat-field bg-cat-card text-sm text-cat-ink shadow"
      >
        {open
          ? rows.map((row, i) => (
              <li
                key={`${row.isCreate ? "create" : "existing"}-${row.option.name}`}
                id={optionId(i)}
                role="option"
                aria-selected={i === activeIndex}
                // Keep focus in the input so blur does not close the list before the click lands.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(row.option.name)}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer justify-between px-2 py-1 ${
                  i === activeIndex ? "bg-cat-green text-[#fff9eb]" : "text-cat-ink"
                }`}
              >
                <span>{row.isCreate ? `Create "${row.option.name}"` : row.option.name}</span>
                <span className="text-xs opacity-75">{row.option.code}</span>
              </li>
            ))
          : null}
        {open && rows.length === 0 ? <li className="px-2 py-1 text-cat-muted">Type to create a category</li> : null}
      </ul>
      {error ? (
        <span id={errorId} role="alert" className="mt-1 block text-sm text-red-800">
          {error}
        </span>
      ) : null}
    </div>
  );
}
