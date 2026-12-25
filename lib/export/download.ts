import { isFixture } from "../engines/evidence";
import { anonymizeResults } from "../anonymize";
import type { Results } from "./claims";

export function exportDraft(
  pursuit: { opportunityName?: string; clientName?: string },
  results: Results, maskBuyer = false, aliases = "",
) {
  const buyer = pursuit.clientName?.trim();
  const names = aliases.split(",").map(v => v.trim()).filter(Boolean);
  if (maskBuyer && !buyer && !names.length) return null;
  const title = pursuit.opportunityName?.trim() || "Pursuit";
  const first = buyer?.split(/\s+/)[0] ?? "";
  const shortTitle = first.length >= 5 && !/^(?:group|united|global|first|national|american)$/i.test(first)
    && title.toLowerCase().startsWith(first.toLowerCase() + " ");
  if (shortTitle) names.push(first);
  // Older drafts may predate filtering synthetic retrieval. Remove those
  // records from the export copy before either document builder sees them.
  const filtered = results.match?.matches ? {
    ...results,
    match: {
      ...results.match,
      matches: results.match.matches.filter(m =>
        !isFixture([m.docName, m.clientDescriptor, m.outcome, m.whyRelevant].join(" "))),
    },
  } : results;
  const cleaned = anonymizeResults(filtered, maskBuyer ? { clientName: buyer, aliases: names } : {});
  return {
    opportunityName: maskBuyer ? "Confidential" :
      buyer && !shortTitle && !title.toLowerCase().includes(buyer.toLowerCase()) ? buyer + " — " + title : title,
    results: cleaned,
  };
}

export function downloadName(title: string, kind: "docx" | "pptx") {
  const stem = Array.from(title.replace(/[\p{C}<>:"/\\|?*]+/gu, " ").trim().replace(/\s+/g, "-")
    .replace(/^\.+/, "")).slice(0, 60).join("") || "Pursuit";
  return stem + (kind === "docx" ? "-proposal.docx" : "-deck.pptx");
}

export function disposition(filename: string) {
  const ascii = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, c => "%" + c.charCodeAt(0).toString(16));
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
