import type { CandidateFact } from "../../../lib/librarian-decision/candidates";
import { runAdvisor } from "../../../lib/librarian-decision/advisor";
import { runLibrarian } from "../../../lib/librarian-decision/librarian";
import {
  validateContextPackage,
  type ContextPackage,
} from "../../../lib/librarian-decision/context-package";
import { StatusSchema } from "../../../lib/catalogue/types";
import type { DecisionFailureReason } from "../../../lib/librarian-decision/decision-service";

export const MAX_NEED_CHARS = 1_000;
export const MAX_REPLY_CHARS = 1_000;
export const MAX_CANDIDATE_FACTS = 200;

type AskErrorCode = "quota" | "timeout" | "upstream" | "invalid_request";

const STATUS_BY_ERROR: Record<Exclude<AskErrorCode, "invalid_request">, number> = {
  quota: 503,
  upstream: 503,
  timeout: 504,
};

function errorResponse(error: AskErrorCode, status: number, reason?: DecisionFailureReason): Response {
  return Response.json(reason ? { error, reason } : { error }, { status, headers: { "cache-control": "no-store" } });
}

/** Maps any internal failure reason onto the public codes; never exposes detail. */
function failureResponse(reason: DecisionFailureReason): Response {
  const code: Exclude<AskErrorCode, "invalid_request"> =
    reason === "quota" ? "quota" : reason === "timeout" ? "timeout" : "upstream";
  return errorResponse(code, STATUS_BY_ERROR[code], reason);
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isCandidateFact(v: unknown): v is CandidateFact {
  return (
    isRecord(v) &&
    typeof v.itemId === "string" &&
    v.itemId.length > 0 &&
    StatusSchema.safeParse(v.status).success &&
    Array.isArray(v.careLinks) &&
    v.careLinks.every((l) => typeof l === "string") &&
    Array.isArray(v.facts)
  );
}

/**
 * POST { need, candidateFacts, priorContext?, reply? }
 *   -> { recommendation, context }
 *    | { error: "quota" | "timeout" | "upstream" | "invalid_request", reason?: DecisionFailureReason }
 * Stateless: nothing is stored on the server.
 */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("invalid_request", 400);
  }
  if (!isRecord(body)) return errorResponse("invalid_request", 400);

  const { need, candidateFacts, priorContext, reply } = body;
  if (typeof need !== "string" || need.trim().length === 0 || need.length > MAX_NEED_CHARS) {
    return errorResponse("invalid_request", 400);
  }
  if (
    !Array.isArray(candidateFacts) ||
    candidateFacts.length > MAX_CANDIDATE_FACTS ||
    !candidateFacts.every(isCandidateFact)
  ) {
    return errorResponse("invalid_request", 400);
  }
  if (reply !== undefined && (typeof reply !== "string" || reply.trim().length === 0 || reply.length > MAX_REPLY_CHARS)) {
    return errorResponse("invalid_request", 400);
  }
  // A reply needs the stored Context_Package; without it nothing is called.
  if (reply !== undefined && priorContext === undefined) {
    return errorResponse("invalid_request", 400);
  }
  if (reply === undefined && priorContext !== undefined) {
    return errorResponse("invalid_request", 400);
  }

  try {
    let context: ContextPackage;
    if (reply !== undefined) {
      const validated = validateContextPackage(priorContext);
      if ("failure" in validated) return errorResponse("invalid_request", 400);
      context = validated;
    } else {
      const librarian = await runLibrarian(need, candidateFacts);
      if (!librarian.ok) return failureResponse(librarian.error);
      context = librarian.context;
    }

    const advisor = await runAdvisor(need, context, candidateFacts, reply);
    if (!advisor.ok) return failureResponse(advisor.error);

    return Response.json(
      { recommendation: advisor.recommendation, context },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    // The runners should never throw; never leak detail if they do.
    return errorResponse("upstream", 503, "network");
  }
}
