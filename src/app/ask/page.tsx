"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { ConsultedPanel } from "../../components/ConsultedPanel";
import { OutcomeBadge } from "../../components/OutcomeBadge";
import { ProposedUpdateCard } from "../../components/ProposedUpdateCard";
import type { Catalogue } from "../../lib/catalogue/types";
import { useCatalogue } from "../../lib/catalogue/useCatalogue";
import { describeConsultedPanel } from "../../lib/librarian-decision/consulted-view";
import { failureMessage } from "../../lib/librarian-decision/decision-service";
import {
  MAX_NEED_LENGTH,
  useLibrarianConversation,
  type ConversationTurn,
} from "../../lib/librarian-decision/conversation";

const NO_CARE_INFO = "No care information is available for this product.";
const FINAL_DECISION_NOTE =
  "The librarian only suggests. You make the final decision, and nothing is bought, booked or repaired for you.";
const DATA_USE_NOTE =
  "Questions sent to the librarian may be used by Google to improve its products. Please keep demonstration content made up.";

const INPUT_MESSAGE = {
  empty: "Please type a question first.",
  "too-long": `Questions are limited to ${MAX_NEED_LENGTH.toLocaleString("en-US")} characters. Please shorten it.`,
} as const;

function safeHref(value: string): string | null {
  try {
    const u = new URL(value);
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

function itemName(cat: Catalogue, itemId: string): string {
  const item = cat.items.find((i) => i.itemId === itemId);
  const product = item ? cat.products[item.productId] : undefined;
  const name = product?.name.value;
  return [name, item?.callNumber].filter(Boolean).join(" ") || itemId;
}

type RecommendationTurn = Extract<ConversationTurn, { kind: "recommendation" }>;

function CareSection({ turn, cat }: { turn: RecommendationTurn; cat: Catalogue }) {
  const { recommendation } = turn;
  if (recommendation.outcome !== "care-repair") return null;
  const options = recommendation.careOptions ?? [];
  return (
    <div className="mt-3 space-y-2">
      <h3 className="text-sm font-bold uppercase text-stone-700">Care links</h3>
      {options.length === 0 && (
        <p className="text-sm font-semibold">General advice</p>
      )}
      <ul className="space-y-1 text-sm">
        {recommendation.citedItemIds.map((id) => {
          const forItem = options.filter((o) => o.itemId === id);
          return (
            <li key={id}>
              <span className="font-semibold">{itemName(cat, id)}: </span>
              {forItem.length === 0 ? (
                <span className="italic text-stone-600">{NO_CARE_INFO}</span>
              ) : (
                forItem.map((o, i) => {
                  const href = safeHref(o.careLink);
                  return href ? (
                    <a
                      key={`${o.careLink}-${i}`}
                      href={href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mr-2 text-blue-900 underline"
                    >
                      Care guide: {linkLabel(href)}
                    </a>
                  ) : (
                    <span key={`${o.careLink}-${i}`} className="mr-2">
                      {o.careLink} (not a valid link)
                    </span>
                  );
                })
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Ask_Screen: ask the librarian a question about the Catalogue.
 *
 * Requirements: 1.1, 1.3, 1.4, 1.5, 1.6, 4.4, 4.5, 4.7, 5.8, 5.9, 5.10, 8.2, 8.4, 8.6, 9.5, 11.2, 11.7
 */
export default function AskPage() {
  const cat = useCatalogue();
  const conv = useLibrarianConversation(cat);
  const { state } = conv;
  const [need, setNeed] = useState("");
  const [replyText, setReplyText] = useState("");

  const ready = !cat.loading && cat.catalogue !== null;
  const asking = state.stage === "asking";
  const awaitingReply = state.stage === "awaiting-reply";
  const canAsk = ready && !asking && !awaitingReply;
  const lastRecommendationIndex = state.turns.map((t) => t.kind).lastIndexOf("recommendation");

  function submitNeed(e: FormEvent) {
    e.preventDefault();
    if (!canAsk) return;
    conv.ask(need);
    setNeed("");
  }

  function submitReply(e: FormEvent) {
    e.preventDefault();
    if (!ready || !awaitingReply) return;
    conv.reply(replyText);
    setReplyText("");
  }

  const inputMessage = state.inputError ? INPUT_MESSAGE[state.inputError] : null;
  const pending = state.pendingProposedUpdate;
  const pendingItem = pending && cat.catalogue ? cat.catalogue.items.find((i) => i.itemId === pending.itemId) : undefined;
  const pendingProduct = pendingItem && cat.catalogue ? cat.catalogue.products[pendingItem.productId] : undefined;

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 font-mono text-stone-900">
      <header className="flex items-baseline justify-between border-b-2 border-stone-700 pb-2">
        <h1 className="text-2xl font-bold">Ask the librarian</h1>
        <Link href="/" className="underline">
          Back to the drawer
        </Link>
      </header>

      <p className="text-sm">{FINAL_DECISION_NOTE}</p>
      <p className="text-xs text-stone-700">{DATA_USE_NOTE}</p>

      {cat.loading && <p role="status">Loading your catalogue…</p>}
      {!cat.loading && !cat.catalogue && (
        <p role="alert">Your catalogue could not be loaded, so questions are unavailable.</p>
      )}

      <form onSubmit={submitNeed} className="space-y-2">
        <label htmlFor="need" className="block text-sm font-bold">
          What do you need?
        </label>
        <textarea
          id="need"
          value={need}
          onChange={(e) => setNeed(e.target.value)}
          disabled={!canAsk}
          rows={3}
          aria-describedby={inputMessage ? "need-error" : undefined}
          className="w-full rounded-sm border border-stone-500 bg-white p-2 disabled:bg-stone-200"
        />
        {inputMessage && !awaitingReply && (
          <p id="need-error" role="alert" className="text-sm text-red-800">
            {inputMessage}
          </p>
        )}
        <button
          type="submit"
          disabled={!canAsk}
          className="rounded border border-stone-900 bg-stone-900 px-3 py-1 font-semibold text-amber-50 disabled:opacity-50"
        >
          {asking ? "Asking…" : "Ask"}
        </button>
      </form>

      <section aria-label="Conversation" className="space-y-3">
        {state.turns.map((turn, index) => {
          switch (turn.kind) {
            case "need":
              return (
                <p key={index} className="rounded-sm border border-stone-400 bg-white p-2">
                  <span className="font-bold">You: </span>
                  {turn.text}
                </p>
              );
            case "reply":
              return (
                <p key={index} className="rounded-sm border border-stone-400 bg-white p-2">
                  <span className="font-bold">You: </span>
                  {turn.text}
                </p>
              );
            case "clarifying-question":
              return (
                <p key={index} className="rounded-sm border border-stone-400 bg-amber-100 p-2">
                  <span className="font-bold">Librarian asks: </span>
                  {turn.question}
                </p>
              );
            case "decision-failure":
              return (
                <div key={index} role="alert" className="rounded-sm border border-stone-500 bg-stone-100 p-2">
                  <p>{failureMessage(turn.reason)}</p>
                  {index === state.turns.length - 1 && state.stage === "failed" && (
                    <button
                      type="button"
                      onClick={conv.retry}
                      className="mt-2 rounded border border-stone-900 bg-white px-3 py-1 font-semibold"
                    >
                      Try again
                    </button>
                  )}
                </div>
              );
            case "recommendation": {
              const catalogue = cat.catalogue;
              return (
                <article key={index} className="space-y-2 rounded-sm border border-stone-400 bg-amber-50 p-3 shadow-md">
                  <OutcomeBadge outcome={turn.recommendation.outcome} />
                  {turn.context.lookupStatus === "no-suitable-match" && (
                    <p className="text-sm font-semibold">No such item found in your Booshelf.</p>
                  )}
                  <p>{turn.recommendation.explanation}</p>
                  {catalogue && <CareSection turn={turn} cat={catalogue} />}
                  {catalogue && (
                    <ConsultedPanel
                      entries={describeConsultedPanel(catalogue, turn.context, turn.recommendation)}
                      lookupStatus={turn.context.lookupStatus}
                    />
                  )}
                  {index === lastRecommendationIndex && pending && (
                    <ProposedUpdateCard
                      update={pending}
                      callNumber={pendingItem?.callNumber}
                      productName={pendingProduct?.name.value}
                      onConfirm={() => void conv.confirmUpdate()}
                      onDismiss={conv.dismissUpdate}
                    />
                  )}
                  {index === lastRecommendationIndex && conv.updateError && (
                    <p role="alert" className="text-sm text-red-800">
                      {conv.updateError}
                    </p>
                  )}
                </article>
              );
            }
          }
        })}
        {asking && <p role="status">The librarian is looking…</p>}
      </section>

      {awaitingReply && (
        <form onSubmit={submitReply} className="space-y-2">
          <label htmlFor="reply" className="block text-sm font-bold">
            Your answer
          </label>
          <input
            id="reply"
            type="text"
            value={replyText}
            onChange={(e) => setReplyText(e.target.value)}
            disabled={!ready}
            className="w-full rounded-sm border border-stone-500 bg-white p-2"
          />
          {inputMessage && (
            <p role="alert" className="text-sm text-red-800">
              {inputMessage}
            </p>
          )}
          <button
            type="submit"
            disabled={!ready}
            className="rounded border border-stone-900 bg-stone-900 px-3 py-1 font-semibold text-amber-50 disabled:opacity-50"
          >
            Send answer
          </button>
        </form>
      )}
    </main>
  );
}
