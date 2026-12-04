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
      className={`flex flex-col overflow-hidden rounded-[4px] border border-cat-line bg-cat-card ${className}`}
    >
      <header className="flex items-start justify-between gap-2 border-b border-cat-rule px-4 pb-2 pt-3">
        <span className="font-typewriter text-xs font-bold uppercase text-cat-muted">
          Proposed update{productName ? `: ${productName}` : ""}
        </span>
        {callNumber && <CallNumber value={callNumber} />}
      </header>
      <dl className="space-y-2 px-4 py-3 text-sm text-cat-ink">
        <div>
          <dt className="font-typewriter text-xs font-bold uppercase text-cat-muted">Field</dt>
          <dd>{update.field}</dd>
        </div>
        <div>
          <dt className="font-typewriter text-xs font-bold uppercase text-cat-muted">Current value</dt>
          <dd>{show(update.currentValue)}</dd>
        </div>
        <div>
          <dt className="font-typewriter text-xs font-bold uppercase text-cat-muted">Proposed value</dt>
          <dd className="font-bold">{show(update.proposedValue)}</dd>
        </div>
      </dl>
      <div className="flex gap-2 px-4 pb-4">
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-[3px] border border-cat-green bg-cat-green px-[15px] py-[11px] text-[13px] font-bold text-[#fff9eb] focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green focus-visible:ring-offset-2"
        >
          Confirm
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="rounded-[3px] border border-cat-field bg-cat-card px-[15px] py-[11px] text-[13px] font-bold text-cat-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-cat-green"
        >
          Dismiss
        </button>
      </div>
    </section>
  );
}

export default ProposedUpdateCard;
