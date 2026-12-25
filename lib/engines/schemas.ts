import { z } from "zod";

/** Reusable evidence citation shape. C# tag references the ARMORY CONTEXT block. */
export const evidenceSchema = z.object({
  tag: z
    .string()
    .describe(
      "The [C#] tag referenced from the ARMORY CONTEXT block (e.g., 'C1', 'C3').",
    ),
  quote: z
    .string()
    .describe("A short quoted phrase (< 200 chars) from the cited chunk."),
});

// Engine A — Understand
export const responseProfileSchema = z.enum([
  "RFP",
  "RFI",
  "RFQ",
  "Discussion",
  "Capability",
  "Questionnaire",
  "SOW",
  "Change order",
]);
export type ResponseProfile = z.infer<typeof responseProfileSchema>;

export const opportunityBriefSchema = z.object({
  responseProfile: responseProfileSchema.describe(
    "Classification of the inbound request. What it asks you to submit beats what it calls itself: " +
      "approach+qualifications+team+price = RFP; capability with no pricing = RFI; price for a defined scope = RFQ; " +
      "closed-question workbook = Questionnaire; binding post-win scope = SOW; change to an active SOW = Change order; " +
      "informal executive conversation = Discussion; who-are-you credentials ask = Capability.",
  ),
  profileRationale: z
    .string()
    .describe(
      "One sentence naming the signals that decided the profile classification.",
    ),
  clientDescriptor: z
    .string()
    .describe(
      "Anonymized description of the client, e.g., 'a mid-market beverages brand'. No real names.",
    ),
  objectives: z
    .array(z.string())
    .describe("Top 3–6 objectives the client is trying to achieve."),
  painPoints: z
    .array(z.string())
    .describe("Top 3–6 pain points the RFP surfaces."),
  scope: z
    .string()
    .describe("One-paragraph summary of the scope of services requested."),
  requirements: z
    .array(
      z.object({
        id: z.string().describe("Short id like R1, R2, …"),
        requirement: z.string(),
        category: z
          .enum(["functional", "technical", "compliance", "commercial", "other"]),
        mandatory: z.boolean(),
        responseAction: z
          .enum([
            "Address",
            "Provide Information",
            "Provide Attachment",
            "Acknowledge / Confirm",
            "Deliverable if Awarded",
          ])
          .describe(
            "How the pursuit team should respond to this requirement. " +
              "Address = explain approach (no artifact yet). " +
              "Provide Information = supply specific requested info in the response. " +
              "Provide Attachment = a specific form, doc, or pricing file must accompany the proposal. " +
              "Acknowledge / Confirm = explicitly confirm Aberdeen can comply. " +
              "Deliverable if Awarded = something Aberdeen would produce during the engagement.",
          ),
      }),
    )
    .describe(
      "Requirements matrix (compliance-style). Cover the key items — don't dump everything.",
    ),
  evaluationCriteria: z
    .array(z.string())
    .describe("How proposals will be evaluated / scored."),
  timeline: z
    .array(
      z.object({
        milestone: z.string(),
        date: z.string().describe("Date or relative phrase, e.g., 'Day 14'"),
      }),
    )
    .describe("Key RFP dates: questions due, submission due, award, kickoff."),
  risksAndConstraints: z.array(z.string()),
  jurisdiction: z.enum(["federal", "state-local", "private", "unknown"]),
  complianceNotes: z
    .string()
    .describe(
      "Formatting/submission rules to respect (page limits, fonts, sections, portal upload, etc).",
    ),
  stakeholderQuestions: z
    .array(z.string())
    .describe("Questions to submit back to the client during the Q&A window."),
});
export type OpportunityBrief = z.infer<typeof opportunityBriefSchema>;

// Engine B — Strategize
const angleSchema = z.object({
  summary: z
    .string()
    .describe(
      "One tight sentence (<25 words) capturing the angle. Displayed as a bold lead.",
    ),
  bullets: z
    .array(
      z.object({
        headline: z
          .string()
          .describe(
            "2–5 word bolded phrase — the main aspect that will be visually highlighted.",
          ),
        body: z
          .string()
          .describe(
            "One short sentence (<25 words) explaining the headline. Concrete, not generic.",
          ),
      }),
    )
    .min(1)
    .describe("Aim for 3-4 bullets."),
});

export const winStrategySchema = z.object({
  pointOfView: z
    .string()
    .describe(
      "One tight paragraph articulating Aberdeen's point of view on this opportunity.",
    ),
  winThemes: z
    .array(
      z.object({
        title: z.string().describe("Punchy theme title (<10 words)."),
        humanAngle: angleSchema.describe(
          "The Aberdeen human element for this theme (culture, ownership, referral workforce, etc.). LEAD WITH THIS — Aberdeen's people-and-culture story is our strongest differentiator.",
        ),
        technicalAngle: angleSchema.describe(
          "The technical / delivery angle for this theme. Comes after the human angle.",
        ),
        evidence: z.array(evidenceSchema),
      }),
    )
    .min(1)
    .describe("Aim for 3-4 win themes."),
  differentiators: z
    .array(
      z.object({
        claim: z.string(),
        why: z.string(),
        evidence: z.array(evidenceSchema),
      }),
    )
    .describe(
      "Grounded 'Why Aberdeen instead of another firm?' — every differentiator must cite Armory evidence or say 'Not evidenced in Armory'.",
    ),
  competitivePositioning: z
    .string()
    .describe(
      "Short read on what typical competitors will over-index on, and how Aberdeen differentiates.",
    ),
});
export type WinStrategy = z.infer<typeof winStrategySchema>;

// Engine C — Match
export const evidenceMapSchema = z.object({
  matches: z
    .array(
      z.object({
        rank: z.number().int().min(1).describe("1-based rank; 1 is the closest analog."),
        docName: z.string().describe("Name of the Armory doc / case study."),
        docTag: z.string().describe("The [C#] tag from ARMORY CONTEXT."),
        clientDescriptor: z
          .string()
          .describe(
            "Anonymized descriptor of the past client (industry + rough size). No real names.",
          ),
        whyRelevant: z
          .string()
          .describe(
            "Why this Aberdeen work is relevant to the RFP requirements.",
          ),
        rfpRequirementsAddressed: z
          .array(z.string())
          .describe(
            "Short self-explanatory phrases (2–6 words) describing each RFP requirement this evidence supports. " +
              "Examples: 'Data governance', 'AI bias monitoring', 'Contractor onboarding workflow'. " +
              "DO NOT return bare requirement IDs like 'R5' or 'R12' — every entry must be a human-readable phrase.",
          ),
        outcome: z
          .string()
          .describe(
            "Measurable outcome from the cited engagement, if named in the Armory chunk.",
          ),
      }),
    )
    .describe(
      "Up to 4 entries, closest analog first. Return an EMPTY array when nothing in the " +
        "ARMORY CONTEXT is a genuine analog - never stretch an adjacent credential to fill it.",
    ),
  gaps: z
    .array(z.string())
    .describe(
      "Requirements where no strong Armory evidence exists — flag them so pursuit team can fill.",
    ),
});
export type EvidenceMap = z.infer<typeof evidenceMapSchema>;

// Engine D — Design
export const solutionBlueprintSchema = z.object({
  approach: z
    .string()
    .describe("2–3 paragraphs summarizing the proposed solution approach."),
  workstreams: z
    .array(
      z.object({
        name: z.string(),
        objective: z.string(),
        keyActivities: z.array(z.string()),
      }),
    )
    .min(1)
    .describe("Aim for 3-5 workstreams organized around the client's scope areas."),
  staffingModel: z
    .array(
      z.object({
        role: z.string(),
        responsibility: z.string(),
        allocationPct: z
          .number()
          .describe("Rough allocation percentage for this engagement."),
      }),
    )
    .min(1)
    .describe("Aim for 3-6 named roles sized to the engagement."),
  deliveryTimeline: z
    .array(
      z.object({
        milestone: z
          .string()
          .describe(
            "SHORT milestone name (<8 words). Examples: 'Engagement kickoff', 'Phase 1 foundation complete', 'Pilot cohort onboarded'. Do NOT include descriptions or outcomes here.",
          ),
        weekOffset: z
          .string()
          .describe("Timing like 'Week 1', 'Week 4', 'Month 3'."),
      }),
    )
    .describe(
      "Post-award delivery milestones sized to the RFP's stated engagement length. Keep each milestone name terse.",
    ),
});
export type SolutionBlueprint = z.infer<typeof solutionBlueprintSchema>;

// Engine E — Create
//
// Scope note: earlier iterations of this engine also produced a full
// proposalOutline and a deckSpec. The DOCX export now walks the spine from
// method/aberdeen-pursuit/references/proposal-spine.md and the PPT builds
// slides directly from the other engines' results, so both those fields were
// unused end-to-end but were forcing Create to generate 60-100% more output
// tokens — pushing the full pipeline past Vercel Hobby's 300s function cap.
// Kept optional so a pursuit that was cached with those fields still renders
// them in the Create tab; new runs skip them.
export const proposalDraftSchema = z.object({
  draftSections: z.object({
    executiveSummary: z.string().describe("~250 words. Lead with human element."),
    ourUnderstanding: z
      .string()
      .describe("~300 words. Show we understand the client's problem, not just capabilities."),
    proposedApproach: z
      .string()
      .describe("~350 words. Concrete, grounded in the workstreams."),
  }),
  whyAberdeen: z
    .string()
    .describe(
      "~200 words distilling the differentiators + culture into a single 'Why Aberdeen' passage. " +
        "Do NOT include [C#] citation tags inline — write clean prose without any bracketed reference tokens.",
    ),
  // Optional legacy fields — not required from new runs.
  proposalOutline: z
    .array(
      z.object({
        section: z.string(),
        purpose: z.string(),
        keyPoints: z.array(z.string()),
      }),
    )
    .optional(),
  deckSpec: z
    .array(
      z.object({
        slideTitle: z.string(),
        bullets: z.array(z.string()),
        speakerNotes: z.string(),
        layout: z.enum(["title", "content", "twoColumn", "quote", "closer"]),
      }),
    )
    .optional(),
});
export type ProposalDraft = z.infer<typeof proposalDraftSchema>;
