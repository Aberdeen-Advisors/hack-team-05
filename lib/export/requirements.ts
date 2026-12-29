import type { OpportunityBrief } from "@/lib/engines/schemas";

// Screen only for conflicts with restrictions present in this brief. The
// saved wording remains available for human review alongside the export.
const conflicts: [string, RegExp, RegExp][] = [
  ["permanent staffing", /\b(?:avoids?|limit|without|no|prevent)\b.{0,60}\bpermanent\b.{0,60}\b(?:headcount|staff|hires)/i,
    /\b(?:add|hire|increase|expand)\b.{0,40}\bpermanent\b.{0,20}\b(?:positions?|roles?|staff|employees?|headcount|hires?|FTEs?)\b/i],
  ["retail price", /(?:99\s*(?:cents?|¢)|\$0?\.99)/i,
    /\b(?:raise|increase|change|lift)\b.{0,25}\bprice\b|\bprice increase\b/i],
  ["ingredient quality", /\b(?:protect|preserve|maintain|downgrades?)\b.{0,40}\bingredient quality\b/i,
    /\b(?:downgrade|reduce|lower)\b.{0,20}\bingredient quality\b/i],
  ["recipe", /\b(?:protect|preserve|maintain|unchanged|no|without|downgrades?)\b.{0,80}\brecipe\b/i,
    /\b(?:alter|change|modify|downgrade|replace)\b.{0,20}\brecipe\b/i],
  ...["wages", "benefits", "staffing ratios", "autonomy"].map((item): [string, RegExp, RegExp] => [
    item,
    new RegExp("\\b(?:protect|preserve|maintain|no|without|avoid|recommendation that reduces)\\b.{0,100}\\b" + item + "\\b", "i"),
    new RegExp("\\b(?:cut|lower|reduce|eliminate|remove|restrict)\\b(?: (?:the|employee|crew|staff|store|local|existing)){0,3} " + item + "\\b", "i"),
  ]),
];

export function constraintReview(brief?: OpportunityBrief) {
  const restrictions = [
    ...(brief?.risksAndConstraints ?? []),
    ...(brief?.requirements ?? []).filter(r => r.mandatory).map(r => r.requirement),
  ];
  const active = conflicts.filter(([, rule]) => restrictions.some(line => rule.test(line.replace(/\s+/g, " "))));
  return (sentence: string) => {
    const clauses = sentence.split(/[,;]|\b(?:but|however)\b/i);
    return active.find(([label, , action]) => clauses.some(clause => {
      // Remove just the protected price phrase. A competing recommendation
      // in the same clause still needs review.
      const candidate = label === "retail price"
        ? clause.replace(/\bno\s+room\s+(?:to\s+(?:raise|increase|change|lift)\s+|for\s+(?:a\s+)?)(?:the\s+)?(?:retail\s+)?price(?:\s+increase)?\b/gi, " ")
        : clause;
      return (
        !/\b(?:never|not|without|avoid|reject|prohibit|cannot|won't)\b/i.test(clause)
        && action.test(candidate)
      );
    }))?.[0];
  };
}

// Internal requirement keys (R...) never establish the client's numbering.
export function deliverablesFor(brief?: OpportunityBrief) {
  const rows = (brief?.requirements ?? [])
    .filter(row => row.responseAction === "Deliverable if Awarded")
    .map(row => {
      const title = row.requirement.trim();
      const prefix = /^(?:deliverable\s+)?(D-?\d+(?:\.\d+)*[a-z]?)\b[\s:–—.-]*/i.exec(title);
      const key = /^D-?\d+(?:\.\d+)*[a-z]?$/i.test(row.id) ? row.id : "";
      const id = prefix?.[1] ?? key;
      return { id, title: title.slice(prefix?.[0].length ?? 0), key };
    });
  const warnings: string[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const id = row.id.toUpperCase();
    if (!id || seen.has(id) || (row.key && row.key.toUpperCase() !== id)) {
      warnings.push("[NEEDS INPUT] Verify deliverable ID for " + row.title + " with the engagement lead.");
    }
    if (id) seen.add(id);
  }
  // A gap in sequential numbers alone is not evidence of an omission.
  const declared = brief?.complianceNotes?.match(/required deliverables\s*:\s*([^\n;]+)/i)?.[1];
  for (const id of new Set(declared?.match(/\bD-?\d+(?:\.\d+)*[a-z]?\b/gi))) {
    if (!seen.has(id.toUpperCase())) {
      warnings.push("[NEEDS INPUT] Review missing deliverable " + id + " with the engagement lead.");
    }
  }
  return { rows, warnings };
}

// Keep source wording together with its qualifiers. Do not infer a count from
// the number of matches or treat permission to cite as permission to contact.
export function referenceRequirements(brief?: OpportunityBrief): string[] {
  const candidates = [
    ...(brief?.requirements ?? []).map(row => row.requirement),
    ...(brief?.complianceNotes ?? "").split(/\n|(?<=[.!?])\s+/),
  ];
  return [...new Set(candidates.map(line => line.trim()).filter(line =>
    /\b(?:references|client reference|reference contacts?)\b/i.test(line)
    && !/\b(?:cross[- ]references|references to)\b/i.test(line)
  ))];
}

export const REFERENCE_CHECK =
  "confirm reference count, eligibility, recency and permission to contact";
