import {
  evidenceMapSchema, opportunityBriefSchema, solutionBlueprintSchema,
} from "../../lib/engines/schemas";

// Hand-authored examples. RFP section 4 supplies the deliverable numbers.
// Deliberately incomplete: a proposal must not imply clearance to submit.
const cases = [
  {
    name: "Cascadia", evidence: "adjacent", references: 3,
    constraints: ["14-person IT team", "Avoid material permanent headcount growth"],
    deliverables: ["Assessment", "Architecture", "Migration roadmap", "Lean staffing", "Board presentation"],
    weeks: [1, 2, 3, 4, 5, 6, 8, 10, 14, 16],
    closing: ["Roadmap drafting", "Board presentation"],
  },
  {
    name: "Sonora", evidence: "direct", references: 2,
    constraints: ["99 cents for five years", "Protect wages, benefits and recipe"],
    deliverables: ["Cost diagnostic", "Procurement", "Packaging and logistics", "Scenario model", "Board presentation"],
    weeks: [1, 2, 4, 5, 7, 8, 10, 12, 17, 20],
    closing: ["Scenario model", "Board presentation"],
  },
  {
    name: "Wayfarer", evidence: "none", references: 2,
    constraints: ["Preserve crew wages, benefits, staffing ratios and autonomy"],
    deliverables: ["Growth assessment", "Assortment concepts", "Culture risk", "Growth roadmap", "Board presentation"],
    weeks: [1, 3, 5, 7, 9, 10, 12, 14, 15, 16],
    closing: ["D4 and D5 delivery", "Tool transfer"],
  },
] as const;

export const scenarios = cases.map(c => {
  const milestones = ["Project kickoff", "Data review", "Interviews", "Baseline",
    "Options", "Workshop", "Validation", "Decision gate", ...c.closing];
  const design = solutionBlueprintSchema.parse({
    approach: "Test options against the stated constraints.",
    workstreams: [{ name: "Planning", objective: "Evaluate options", keyActivities: ["Interview users"] }],
    staffingModel: [{ role: "Proposed lead", responsibility: "Coordinate delivery", allocationPct: 50 }],
    deliveryTimeline: milestones.map((milestone, i) => ({ milestone, weekOffset: "Week " + c.weeks[i] })),
  });
  const understand = opportunityBriefSchema.parse({
    responseProfile: "RFP", profileRationale: "Formal solicitation", clientDescriptor: c.name,
    objectives: ["Choose a plan"], painPoints: ["Limited capacity"], scope: c.constraints.join(". "),
    // Internal R numbers are intentionally distinct from source D numbers.
    requirements: [3, 1, 2, 4, 5].map((n, i) => ({
      id: "R" + (10 + i), requirement: "D" + n + " — " + c.deliverables[n - 1],
      category: "functional", mandatory: true, responseAction: "Deliverable if Awarded",
    })),
    evaluationCriteria: ["Relevant experience"], timeline: [], risksAndConstraints: c.constraints,
    jurisdiction: "private", complianceNotes: "Minimum " + c.references + " references",
    stakeholderQuestions: [],
  });
  const match = evidenceMapSchema.parse({
    matches: c.evidence === "none" ? [] : [{
      rank: 1, docName: "Synthetic example", docTag: "C1", clientDescriptor: "Fictional manufacturer",
      whyRelevant: c.evidence === "direct" ? "Packaging cost analysis" : "Adjacent planning method",
      rfpRequirementsAddressed: [c.deliverables[0]],
      outcome: c.evidence === "direct" ? "Completed packaging analysis" : "Target of 80% alignment",
    }],
    gaps: ["No approved reference contacts"],
  });
  return { opportunityName: "Synthetic " + c.name, results: { design, understand, match },
    evidence: c.evidence };
});

