import type { LanguageModelUsage } from "ai";

export const CONTEXT_LIMIT = 70_000;
export const METHOD_VERSION = "0.4.0";

export type StageStats = {
  model: string;
  method: string;
  started: number;
  elapsedMs: number;
  retries: number;
  resumed?: boolean;
  input: number;
  output: number;
  read: number;
  written: number;
  missing: boolean;
  cost: number | null;
};

// USD per million tokens, Vercel AI Gateway public base rates, Dec 2026.
// No regional surcharges, discounts, retrieval or embedding charges.
const readRates = new Map([
  ["anthropic/claude-sonnet-5", 0.2],
  ["anthropic/claude-sonnet-5.6", 0.1],
]);

export function stageStats(model: string, started: number, attempts: (LanguageModelUsage | undefined)[]): StageStats {
  let input = 0, output = 0, read = 0, written = 0, missing = false;
  for (const usage of attempts) {
    if (usage?.inputTokens == null || usage.outputTokens == null) missing = true;
    input += usage?.inputTokens ?? 0;
    output += usage?.outputTokens ?? 0;
    read += usage?.inputTokenDetails?.cacheReadTokens ?? 0;
    written += usage?.inputTokenDetails?.cacheWriteTokens ?? 0;
  }
  const rate = readRates.get(model);
  const cost = missing || rate == null || input < read + written ? null :
    ((input - read - written) * 2 + read * rate + written * 2.5 + output * 10) / 1e6;
  return { model, method: METHOD_VERSION, started, elapsedMs: Date.now() - started,
    retries: Math.max(0, attempts.length - 1), input, output, read, written, missing, cost };
}

// A manual reconciliation is valid only for the same Gateway session.
// The ledger total already includes billed cancellations. Never add them twice.
export function reconcileCost(estimate: number | null, receipt: string) {
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(receipt.trim())) return null;
  const billed = Number(receipt);
  if (!Number.isFinite(billed)) return null;
  return { billed, difference: estimate === null ? null : billed - estimate };
}
