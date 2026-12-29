import {reconcileRisks} from "../engines/consequences";
import { constraintReview } from "./requirements";
import type {
  OpportunityBrief, ProposalDraft, WinStrategy, EvidenceMap, SolutionBlueprint,
} from "@/lib/engines/schemas";

export type Results = {
  understand?: OpportunityBrief;
  strategize?: WinStrategy;
  match?: EvidenceMap;
  design?: SolutionBlueprint;
  create?: ProposalDraft;
};

export const EMPTY_SEARCH = "No relevant matches were found in this search of the available evidence.";

// Only transform generated prose in an export copy. Preserve the source matrix,
// identifiers, dates, evidence metadata and the user's saved draft.
export function prepareExport(input: Results): Results {
  const results = structuredClone(input);
  const checkConstraint = constraintReview(input.understand);
  function review(text: string): string {
    if (!text) return text;
    return text.split(/((?<=[.!?])\s+|\n+)/).map(sentence => {
      if (/^\s*\[NEEDS INPUT\b/i.test(sentence)) return sentence;
      const conflict = checkConstraint(sentence);
      if (conflict) {
        return "[NEEDS INPUT] Resolve the " + conflict + " constraint with the engagement lead.";
      }
      if (/\b(?:no[- ]layoffs?|(?:will not|won't|never)\s+(?:lay off|cut jobs)|guarantee\w* job security)\b/i.test(sentence)) {
        return "[NEEDS INPUT] Confirm workforce commitments with the engagement lead.";
      }
      if (/\b(?:staffing|team|roster|availability|credentials)\s+(?:(?:is|are|has been|have been)\s+)?(?:confirmed|verified|guaranteed)\b/i.test(sentence)) {
        return "[NEEDS INPUT] Confirm staffing with the practice lead.";
      }
      if (/\b(?:Aberdeen|we|our (?:firm|team))\s+(?:(?:has|have)\s+)?(?:never\s+(?:worked|run|done|delivered|performed|completed|conducted|served|led|supported|undertaken)|no (?:prior |relevant |previous |direct )*(?:experience|track record|engagements?|projects?|equivalent))\b/i.test(sentence)) {
        return results.match?.matches?.length === 0
          ? EMPTY_SEARCH
          : "[NEEDS INPUT] Verify relevant experience with the practice lead.";
      }
      // A model-produced match is not a completion record or credential approval.
      if (/\b(?:completed|delivered|implemented|finished|deployed)\b[^.!?\n]{0,85}\b(?:integrations?|migrations?|rollouts?)\b|\b(?:integrations?|migrations?|rollouts?)\s+(?:(?:was|were|is|are|successfully)\s+)*(?:complete|completed|delivered|implemented)\b/i.test(sentence)) {
        return "[NEEDS INPUT] Verify completion with the delivery lead.";
      }
      if (/\b(?:we|Aberdeen|our (?:team|staff|consultants?))\s+(?:is|are|holds?|has|have)\s+(?:\w+[- ]){0,3}(?:certified|accredited|certifications?)\b/i.test(sentence)) {
        return "[NEEDS INPUT] Verify credentials with the practice lead.";
      }
      const measured = /(?:[$£€]\s*\d|\d[\d,.]*\s*(?:%|percent\b|million\b|basis points\b))/i;
      const attained = /\b(?:achieved|attained|saved|realized|delivered|reduced|increased|improved|aligned|realigned|exceeded)\b/i;
      const savingsClaim = /\b(?:actual savings|savings (?:were|totaled|reached)|(?:we|Aberdeen) cut (?:costs|spend))\b/i;
      if ((attained.test(sentence) || savingsClaim.test(sentence)) && measured.test(sentence)) {
        return /\b(?:sav(?:ed|ings)|costs?|spend)\b/i.test(sentence)
          ? "[NEEDS INPUT] Verify savings with the engagement lead."
          : "[NEEDS INPUT] Verify the measured result with the engagement lead.";
      }
      // Sprint 0 has no approved-reference registry. Even a nonempty match
      // list cannot authorize a past-performance assertion in generated prose.
      if (/\b(?:prior (?:work|engagements?|projects?|results?|exercise|experience|[^\n.!?]{1,45} work)|(?:used|applied) previously|(?:synthetic|target-only) (?:case|exercise|placeholder)|(?:we|Aberdeen|our team) (?:have |has )?(?:mapped|delivered|implemented|deployed|completed|led|performed|executed|worked with))\b/i.test(sentence)) {
        return "[NEEDS INPUT] Confirm a relevant reference with the practice lead.";
      }
      return sentence;
    }).join("");
  }

  const { create, design, strategize, match, understand } = results;
  if (create) {
    create.whyAberdeen = review(create.whyAberdeen);
    const sections = create.draftSections;
    if (sections) {
      sections.executiveSummary = review(sections.executiveSummary);
      sections.proposedApproach = review(sections.proposedApproach);
    }
  }
  if (strategize) {
    strategize.pointOfView = review(strategize.pointOfView);
    strategize.competitivePositioning = review(strategize.competitivePositioning);
    for (const item of strategize.differentiators ?? []) {
      item.claim = review(item.claim);
      item.why = review(item.why);
    }
  }
  if (design) design.approach = review(design.approach);
  for (const stream of design?.workstreams ?? []) {
    stream.objective = review(stream.objective);
    stream.keyActivities = stream.keyActivities?.map(review);
  }
  for (const person of design?.staffingModel ?? []) {
    person.responsibility = review(person.responsibility);
  }
  for (const theme of strategize?.winThemes ?? []) {
    theme.title = review(theme.title);
    for (const angle of [theme.humanAngle, theme.technicalAngle]) {
      if (!angle) continue;
      angle.summary = review(angle.summary);
      for (const bullet of angle.bullets ?? []) {
        bullet.headline = review(bullet.headline);
        bullet.body = review(bullet.body);
      }
    }
  }
  for (const example of match?.matches ?? []) {
    example.whyRelevant = review(example.whyRelevant);
    example.outcome = review(example.outcome);
  }
  if (understand) {
    understand.risksAndConstraints = reconcileRisks(understand);
    understand.scope = review(understand.scope);
    understand.objectives = understand.objectives?.map(review);
    understand.painPoints = understand.painPoints?.map(review);
  }
  return results;
}
