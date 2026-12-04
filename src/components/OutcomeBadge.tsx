import type { Outcome } from "../lib/librarian-decision/recommendation";

/** Fixed label for each Outcome (Requirement 5.9). */
export const OUTCOME_BADGE_TEXT: Record<Outcome, string> = {
  "use-existing": "Use what you have",
  "care-repair": "Care or repair",
  buy: "Buy",
  "check-first": "Check first",
};

interface OutcomeBadgeProps {
  outcome: Outcome;
  className?: string;
}

/**
 * Text-label badge for a Recommendation's Outcome. Every Outcome uses the same
 * styling, so `buy` is never more or less prominent than the others (Requirement 5.8).
 */
export function OutcomeBadge({ outcome, className = "" }: OutcomeBadgeProps) {
  return (
    <span
      className={`inline-block rounded-sm border border-stone-900 px-2 py-0.5 font-mono text-sm font-bold uppercase tracking-widest text-stone-900 ${className}`}
    >
      {OUTCOME_BADGE_TEXT[outcome]}
    </span>
  );
}

export default OutcomeBadge;
