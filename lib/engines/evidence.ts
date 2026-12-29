import type { RetrieveHit } from "../armory/types";

// Apply the same boundary to cached and fresh retrieval before assigning citations.
export function isFixture(text: string) {
  return /\b(?:synthetic|fictional|preview[- ]only|test fixture|mock case study)\b/i.test(text);
}

export function eligibleHits(hits: RetrieveHit[]) {
  return hits.filter(({ chunk }) => !isFixture([chunk.docName, chunk.sectionPath, chunk.text].join(" ")));
}
