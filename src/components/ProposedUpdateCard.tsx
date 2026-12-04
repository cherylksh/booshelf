import type { ProposedUpdate } from "../lib/librarian-decision/recommendation";
import { CallNumber } from "./CallNumber";

interface ProposedUpdateCardProps {
  update: ProposedUpdate;
  /** Shown in the card header when known. */
  callNumber?: string;
  productName?: string;
  onConfirm: () => void;
  onDismiss: () => void;
  className?: string;
}

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "(none)";
  return typeof value === "string" ? value : JSON.stringify(value);
}

/** Shows a Proposed_Update with current and proposed values. Requirement 10.2. */
export function ProposedUpdateCard({
  update,
  callNumber,
  productName,
  onConfirm,
  onDismiss,
  className = "",
}: ProposedUpdateCardProps) {
  return (
    <section
      aria-label="Proposed update"
      className={`flex flex-col overflow-hidden rounded-sm border border-stone-400 bg-amber-50 shadow-md ${className}`}
    >
      <header className="flex items-start justify-between gap-2 border-b-2 border-red-700 px-3 pb-1 pt-2">
        <span className="font-mono text-xs uppercase tracking-wide text-stone-700">
          Proposed update{productName ? `: ${productName}` : ""}
        </span>
        {callNumber && <CallNumber value={callNumber} />}
      </header>
      <dl className="space-y-1 px-3 py-2 font-mono text-sm text-stone-900">
        <div>
          <dt className="text-xs uppercase text-stone-700">Field</dt>
          <dd>{update.field}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase text-stone-700">Current value</dt>
          <dd>{show(update.currentValue)}</dd>
        </div>
        <div>
          <dt className="text-xs uppercase text-stone-700">Proposed value</dt>
          <dd className="font-bold">{show(update.proposedValue)}</dd>
        </div>
      </dl>
      <div className="flex gap-2 px-3 pb-3">
        <button
          type="button"
          onClick={onConfirm}
          className="rounded border border-stone-900 bg-stone-900 px-3 py-1 font-mono text-sm font-semibold text-amber-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
        >
          Confirm
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded border border-stone-700 bg-white px-3 py-1 font-mono text-sm font-semibold text-stone-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-700"
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}

export default ProposedUpdateCard;
