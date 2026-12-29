import type {
  OpportunityBrief,
  ProposalDraft,
  WinStrategy,
  EvidenceMap,
  SolutionBlueprint,
} from "@/lib/engines/schemas";

type Results = {
  understand?: OpportunityBrief;
  strategize?: WinStrategy;
  match?: EvidenceMap;
  design?: SolutionBlueprint;
  create?: ProposalDraft;
};

// Always strip citations. Buyer masking is opt-in and independent of prior-client policy.
export function anonymizeResults(
  results: Results,
  opts: { clientName?: string; aliases?: string[]; replacement?: string } = {},
): Results {
  const raw = opts.clientName?.trim();
  const replacement = opts.replacement ?? "the client";

  const variants = new Set([raw, ...(opts.aliases ?? [])]);
  if (raw) {
    variants.add(raw.replace(/\s+(?:inc|llc|ltd|corp|corporation|company|co|plc|gmbh|s\.a|sa|nv)\.?$/i, ""));
  }
  const names = Array.from(variants).map(v => v?.trim() ?? "").filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(v => escapeRegex(v).replace(/\s+/g, "\\s+"));
  const pattern = names.length
    ? new RegExp("(?<![\\p{L}\\p{N}])(?:" + names.join("|") + ")(?![\\p{L}\\p{N}])", "giu")
    : null;

  // Always strip internal [C#] citation tokens from displayed text — they carry
  // no meaning to a reader and clutter the prose.
  const stripCitations = (s: string) =>
    s.replace(/\s*\[C\d+(?:\s*,\s*C\d+)*\]\s*/gi, " ").replace(/\s{2,}/g, " ");

  const scrub = (input: unknown): unknown => {
    if (typeof input === "string") {
      const out = stripCitations(input);
      return pattern ? out.replace(pattern, () => replacement) : out;
    }
    if (Array.isArray(input)) return input.map(scrub);
    if (input && typeof input === "object") {
      const o: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
        // Drop the evidence arrays entirely — the [C#] tags they carry aren't
        // rendered anywhere useful in exports.
        if (k === "evidence") continue;
        o[k] = scrub(v);
      }
      return o;
    }
    return input;
  };

  return scrub(results) as Results;
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
