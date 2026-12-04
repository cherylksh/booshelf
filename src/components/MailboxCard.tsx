import { useId } from "react";

/**
 * Static "coming soon" placeholder. Makes no network request and asks for no
 * credentials. The connect control is a real, focusable button that is
 * `aria-disabled`, with the disabled state also stated in its visible text.
 *
 * Requirements: 12.1, 12.2, 12.3, 12.4, 12.5, 12.6
 */
export function MailboxCard() {
  const titleId = useId();
  const noteId = useId();
  return (
    <section
      aria-labelledby={titleId}
      className="rounded-sm border border-dashed border-stone-500 bg-amber-50 p-4 font-mono text-sm text-stone-900"
    >
      <h2 id={titleId} className="mb-2 text-lg font-bold">
        Connect your mailbox (coming soon)
      </h2>
      <p>
        Reading purchase-confirmation emails automatically is planned, but it is not available yet. When it
        arrives, a connected mailbox would feed the same intake pipeline as the receipt text you paste today.
      </p>
      <button
        type="button"
        aria-disabled="true"
        aria-describedby={noteId}
        onClick={(e) => e.preventDefault()}
        className="mt-3 cursor-not-allowed border border-stone-400 bg-stone-200 px-3 py-1 text-stone-600"
      >
        Connect mailbox (not available yet)
      </button>
      <p id={noteId} className="mt-1 text-xs text-stone-600">
        This button is disabled. Paste receipt text above instead.
      </p>
    </section>
  );
}
