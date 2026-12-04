import Link from "next/link";
import type { ConsultedEntry } from "../lib/librarian-decision/consulted-view";
import type { LookupStatus } from "../lib/librarian-decision/context-package";
import { CallNumber } from "./CallNumber";

interface ConsultedPanelProps {
  entries: ConsultedEntry[];
  lookupStatus: LookupStatus;
  className?: string;
}

/**
 * Consulted_Panel: the cards the librarian looked at and why.
 * Cited entries are marked by text. Each entry links to its Detail_View.
 * Requirements 7.1-7.6.
 */
export function ConsultedPanel({ entries, lookupStatus, className = "" }: ConsultedPanelProps) {
  return (
    <section
      aria-labelledby="consulted-heading"
      className={`rounded-sm border border-stone-400 bg-amber-50 shadow-md ${className}`}
    >
      <h2
        id="consulted-heading"
        className="border-b-2 border-red-700 px-3 pb-1 pt-2 font-mono text-sm font-bold uppercase tracking-wide text-stone-900"
      >
        Catalogue consulted
      </h2>
      {lookupStatus === "no-suitable-match" && (
        <p className="px-3 py-2 font-mono text-sm text-stone-800">No suitable item was found.</p>
      )}
      {entries.length > 0 && (
        <ul className="divide-y divide-stone-300">
          {entries.map((entry) => (
            <li key={entry.itemId}>
              <Link
                href={`/item/${encodeURIComponent(entry.itemId)}`}
                className="block px-3 py-2 hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="font-mono text-sm font-bold text-stone-900">
                    {entry.productName || "Unknown product"}
                  </span>
                  <CallNumber value={entry.callNumber} />
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs text-stone-700">
                  <span>Status: {entry.status || "unknown"}</span>
                  <span>Match: {entry.matchKind}</span>
                  {entry.cited && (
                    <span className="rounded border border-stone-700 bg-white px-1.5 py-0.5 font-semibold text-stone-900">
                      Cited
                    </span>
                  )}
                </span>
                <span className="mt-1 block font-mono text-sm text-stone-800">{entry.reason}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default ConsultedPanel;
