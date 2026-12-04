import { extractReceiptLines, type ExtractionErrorCode } from "../../../lib/receipt-import/extraction";

export const MAX_RECEIPT_CHARS = 20_000;

const STATUS_BY_ERROR: Record<ExtractionErrorCode, number> = {
  quota: 503,
  upstream: 503,
  timeout: 504,
};

function errorResponse(error: ExtractionErrorCode | "invalid_request", status: number): Response {
  return Response.json({ error }, { status, headers: { "cache-control": "no-store" } });
}

/** POST { text } -> { lines } | { error: "quota" | "timeout" | "upstream" | "invalid_request" } */
export async function POST(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("invalid_request", 400);
  }

  const text = (body as { text?: unknown } | null)?.text;
  if (typeof text !== "string" || text.trim().length === 0 || text.length > MAX_RECEIPT_CHARS) {
    return errorResponse("invalid_request", 400);
  }

  try {
    const outcome = await extractReceiptLines(text);
    if (outcome.ok) {
      return Response.json({ lines: outcome.lines }, { headers: { "cache-control": "no-store" } });
    }
    return errorResponse(outcome.error, STATUS_BY_ERROR[outcome.error]);
  } catch {
    // extractReceiptLines should never throw; never leak detail if it does.
    return errorResponse("upstream", 503);
  }
}
