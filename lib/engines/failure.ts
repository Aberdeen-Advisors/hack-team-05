type Operation = "embedding" | "search" | "generation";
const labels = { embedding: "Evidence embedding", search: "Evidence search", generation: "Model generation" };

export class StageFailure extends Error {
  constructor(readonly operation: Operation, readonly code: string, advice: string) {
    super(labels[operation] + " failed. " + advice);
  }
}

// Never relay SDK messages, headers, inputs, provider response bodies or URLs.
export function diagnose(operation: Operation, err: unknown): StageFailure {
  const fail = (code: string, advice: string) => new StageFailure(operation, code, advice);
  if (operation === "search") {
    return fail("index", "Check the Upstash index connection, dimensions and query permissions.");
  }
  let cause = err;
  for (let i = 0; i < 5 && cause && typeof cause === "object"; i++) {
    if (cause instanceof StageFailure) return cause;
    const e = cause as { name?: string; statusCode?: number; cause?: unknown; lastError?: unknown };
    if (e.name === "GatewayAuthenticationError" || e.statusCode === 401)
      return fail("auth", "AI Gateway authentication failed. Check this deployment’s credentials.");
    if (e.name === "GatewayForbiddenError" || e.statusCode === 403)
      return fail("access", "AI Gateway denied access. Check project and model permissions.");
    if (e.statusCode === 402)
      return fail("billing", "Check the AI Gateway balance and spending limits.");
    if (e.name === "GatewayRateLimitError" || e.statusCode === 429)
      return fail("rate", "AI Gateway rate limit reached. Wait a minute before retrying.");
    if (e.name === "GatewayModelNotFoundError" || e.statusCode === 404)
      return fail("model", "Check the model ID and availability in AI Gateway.");
    if (e.name === "GatewayInvalidRequestError" || e.statusCode === 400)
      return fail("request", "AI Gateway rejected the request. Check model and input limits.");
    if (e.name === "GatewayTimeoutError" || e.name === "TimeoutError" || e.statusCode === 504)
      return fail("timeout", "The provider timed out. Retry from saved work.");
    cause = e.lastError ?? e.cause;
  }
  return fail("unavailable", "Check service availability and retry from saved work.");
}
