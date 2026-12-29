import { streamObject } from "ai";
import { gateway } from "@ai-sdk/gateway";
import type { z } from "zod";
import type { ParsedRfp } from "@/lib/rfp/parse";
import { truncateForContext } from "@/lib/rfp/parse";
import { eligibleHits } from "./evidence";
import { retrieve, formatContext } from "@/lib/armory/retrieve";
import type { RetrieveHit } from "@/lib/armory/types";
import {
  loadEngineRetrieval,
  saveEngineRetrieval,
} from "@/lib/pursuit/store";
import { ABERDEEN_SYSTEM_PROMPT, armoryBlock } from "@/lib/prompts/system";
import {
  METHOD_UNDERSTAND,
  METHOD_STRATEGIZE,
  METHOD_MATCH,
  METHOD_DESIGN,
  METHOD_CREATE,
  profileRuleBlock,
} from "@/lib/prompts/method";
import type { DocType } from "@/lib/armory/types";
import {
  opportunityBriefSchema,
  winStrategySchema,
  evidenceMapSchema,
  solutionBlueprintSchema,
  proposalDraftSchema,
  type OpportunityBrief,
  type WinStrategy,
  type EvidenceMap,
  type SolutionBlueprint,
  type ProposalDraft,
} from "./schemas";

import { stageInput,type ReviewedInput } from "../intake/review";
import { CONTEXT_LIMIT } from "./metrics";
import { pursuitModel } from "./model";

export type EngineName =
  | "understand"
  | "strategize"
  | "match"
  | "design"
  | "create";

export type EngineContext = {
  reviewed?: ReviewedInput;
  signal?: AbortSignal;
  workerModel?: string;
  rfp: ParsedRfp;
  opportunityName?: string;
  clientName?: string;
  /**
   * Pursuit id — enables retrieval caching. When present, each engine's
   * retrieval hits are cached under the pursuit record so re-runs, refreshes,
   * and export re-generation skip the embed+query round-trip and just replay
   * the stored chunks.
   */
  pursuitId?: string;
  /** Prior engine results, if this engine wants to build on them. */
  prior?: Partial<{
    understand: OpportunityBrief;
    strategize: WinStrategy;
    match: EvidenceMap;
    design: SolutionBlueprint;
    create: ProposalDraft;
  }>;
};

/**
 * Retrieve with per-pursuit cache. If the pursuit id is set and a prior
 * cached result exists for this engine, replay it; otherwise hit the vector
 * store and persist the result.
 */
async function cachedRetrieve(
  pursuitId: string | undefined,
  engine: string,
  query: string,
  opts: Parameters<typeof retrieve>[1],
): Promise<RetrieveHit[]> {
  // PostgreSQL pursuits never use the shared prototype cache or unfiltered Armory.
  if (process.env.PURSUIT_DATABASE_URL !== undefined || process.env.PURSUIT_NAMESPACE !== undefined) return [];
  if (pursuitId) {
    const cached = await loadEngineRetrieval<RetrieveHit[]>(pursuitId, engine);
    if (cached && Array.isArray(cached) && cached.length > 0) {
      return eligibleHits(cached);
    }
  }
  const hits = await retrieve(query, opts);
  if (pursuitId) {
    // Fire and forget — a cache miss shouldn't block the engine call.
    saveEngineRetrieval(pursuitId, engine, hits).catch((err) =>
      console.error("[cachedRetrieve.save] failed", err),
    );
  }
  return eligibleHits(hits);
}

/**
 * Prompt-caching structure: the system prompt and the RFP block are identical
 * across all five engines, so they form a cacheable prefix. The RFP block
 * carries an Anthropic cache breakpoint; engines that share a model
 * (understand/strategize/match/design on the Sonnet tier) read the prefix
 * from cache at ~10% of input cost instead of re-paying for it per engine.
 * Engine-specific content (method rules, prior results, Armory context,
 * task) goes after the breakpoint.
 */
function runEngine<T>(args: {
  schema: z.ZodType<T>;
  system: string;
  /** Identical across engines for one pursuit - cached. The RFP block. */
  cachedPrefix: string;
  /** Engine-specific remainder - method, priors, Armory context, task. */
  prompt: string;
  /**
   * Output-token cap. Anthropic defaults to 4096, which truncates even the
   * Understand engine mid-JSON on a large RFP (20+ requirement rows each with
   * id / requirement / category / mandatory / responseAction). Default 16k
   * covers the worst realistic case across all five engines; Sonnet 5 and
   * Opus 5 both support far higher, so the cost impact is only paid when
   * usage actually approaches it.
   */
  signal?: AbortSignal;
  workerModel?: string;
  maxOutputTokens?: number;
}) {
  return streamObject({
    abortSignal: args.signal,
    model: gateway.languageModel(args.workerModel ?? pursuitModel()),
    schema: args.schema,
    system: args.system,
    messages: [
      {
        role: "user" as const,
        content: [
          {
            type: "text" as const,
            text: args.cachedPrefix,
            providerOptions: {
              anthropic: { cacheControl: { type: "ephemeral" } },
            },
          },
          { type: "text" as const, text: args.prompt },
        ],
      },
    ],
    // Sonnet 5 ignores the temperature parameter (warns about it in the AI
    // SDK logs) — omit it entirely rather than pass a value that's dropped.
    maxOutputTokens: args.maxOutputTokens ?? 16000,
    // The AI SDK retries on transient network / rate-limit failures by default.
    // We bump it explicitly because Sonnet 5 occasionally returns malformed
    // structured output on the first pass with very large input context
    // (Design + Create engines feed multiple prior JSON payloads); a single
    // clean retry usually recovers.
    maxRetries: args.workerModel ? 0 : 3, // Worker retries must be recorded separately.
  });
}

/**
 * Compact projections of prior engine results, used to feed downstream engines
 * only the fields they actually need. Passing the full raw JSON of every prior
 * engine into Design / Create bloats input context past 30-50k tokens on a
 * complex RFP, which is a known cause of malformed structured-output responses
 * from Sonnet 5 ('No object generated: could not parse the response').
 */
function compactUnderstand(u: OpportunityBrief): Record<string, unknown> {
  return {
    responseProfile: u.responseProfile,
    clientDescriptor: u.clientDescriptor,
    objectives: u.objectives,
    painPoints: u.painPoints,
    scope: u.scope,
    evaluationCriteria: u.evaluationCriteria,
    complianceNotes: u.complianceNotes,
    // Requirements matrix can be enormous — pass only id + one-line requirement
    // + responseAction so downstream engines can still cite requirements.
    requirements: (u.requirements ?? []).map((r) => ({
      id: r.id,
      requirement: r.requirement,
      responseAction: r.responseAction,
      mandatory: r.mandatory,
    })),
  };
}

function compactStrategize(s: WinStrategy): Record<string, unknown> {
  return {
    pointOfView: s.pointOfView,
    // Themes only need title + one-sentence summaries; bullets and evidence
    // arrays are the biggest inflators of the full JSON.
    winThemes: (s.winThemes ?? []).map((t) => ({
      title: t.title,
      humanSummary: t.humanAngle?.summary,
      technicalSummary: t.technicalAngle?.summary,
    })),
    differentiators: (s.differentiators ?? []).map((d) => ({
      claim: d.claim,
      why: d.why,
    })),
  };
}

function compactMatch(m: EvidenceMap): Record<string, unknown> {
  return {
    matches: (m.matches ?? []).map((match) => ({
      rank: match.rank,
      clientDescriptor: match.clientDescriptor,
      whyRelevant: match.whyRelevant,
      outcome: match.outcome,
      rfpRequirementsAddressed: match.rfpRequirementsAddressed,
    })),
    gaps: m.gaps,
  };
}

function compactDesign(d: SolutionBlueprint): Record<string, unknown> {
  return {
    approach: d.approach,
    workstreams: (d.workstreams ?? []).map((w) => ({
      name: w.name,
      objective: w.objective,
    })),
    staffingSummary: (d.staffingModel ?? []).map((s) => s.role).join(", "),
    deliveryMilestones: (d.deliveryTimeline ?? []).map((t) => ({
      weekOffset: t.weekOffset,
      milestone: t.milestone,
    })),
  };
}

/**
 * The Armory documents an engine actually retrieved, deduped — surfaced to the
 * UI as a per-tab "Sources" strip so a reader can open the underlying deck or
 * proposal and validate the evidence (SharePoint webUrl, or file:// for a
 * local-dir sync).
 */
export type EngineSource = {
  docName: string;
  webUrl: string;
  docType: string;
};

export type EngineLaunch<T> = {
  stream: ReturnType<typeof runEngine<T>>;
  sources: EngineSource[];
};

function sourcesFromHits(hits: RetrieveHit[]): EngineSource[] {
  const seen = new Map<string, EngineSource>();
  for (const h of hits) {
    const key = h.chunk.webUrl || h.chunk.docName;
    if (!seen.has(key)) {
      seen.set(key, {
        docName: h.chunk.docName,
        webUrl: h.chunk.webUrl,
        docType: h.chunk.docType,
      });
    }
  }
  return [...seen.values()];
}

function reviewedBlock(ctx:EngineContext & {reviewed:ReviewedInput},stage:EngineName){
  return JSON.stringify({opportunity:ctx.opportunityName,buyer:ctx.clientName})+"\n"+stageInput(ctx.reviewed,stage);
}
function rfpBlock(rfp: ParsedRfp, opportunityName?: string, clientName?: string) {
  return [
    `OPPORTUNITY: ${opportunityName ?? "(unnamed)"}`,
    `CURRENT BUYER (may be named): ${clientName ?? "(not provided)"}`,
    `REQUEST FILE: ${rfp.fileName}`,
    `JURISDICTION GUESS: ${rfp.jurisdiction}`,
    "",
    "CLIENT REQUEST TEXT (may be an RFP, RFI, RFQ, questionnaire, SOW, or informal request; may be truncated):",
    truncateForContext(rfp, CONTEXT_LIMIT),
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Engine A — Understand
// ---------------------------------------------------------------------------
export async function runUnderstand(ctx: EngineContext) {
  const query = [
    "RFP objectives, requirements, and compliance format",
    ctx.rfp.sections.requirements.slice(0, 1500),
    ctx.rfp.sections.termsAndConditions.slice(0, 1000),
  ]
    .filter(Boolean)
    .join("\n");
  const hits = ctx.workerModel ? [] : await cachedRetrieve(ctx.pursuitId, "understand", query, {
    k: 4,
    docType: ["boilerplate", "services"] satisfies DocType[],
  });
  const { contextText } = formatContext(hits);

  const prompt = [
    METHOD_UNDERSTAND,
    "Keep scored penalties separate from explicit rejection conditions. In risksAndConstraints use the consequence stated for that exact requirement. Never infer disqualification from a score reduction or a mandatory label.",
    "",
    armoryBlock(contextText),
    "",
    "TASK: Produce the OpportunityBrief, applying the INTAKE DISCIPLINE above. Classify the responseProfile first and name the deciding signals in profileRationale. Focus on: what does this client actually need, what must the response comply with, and what questions should the pursuit team send back during the Q&A window. Requirements in the client's own words and order; constraints and format/admin rules captured as mandatory rows; dates checked against today. Use the boilerplate chunks (office locations, standard answers) only if they map to specific requirements.",
  ].join("\n");

  return {
    stream: runEngine({
      signal: ctx.signal, workerModel: ctx.workerModel,
      schema: opportunityBriefSchema,
      system: ABERDEEN_SYSTEM_PROMPT,
      cachedPrefix: ctx.reviewed ? reviewedBlock({...ctx,reviewed:ctx.reviewed},"understand") : rfpBlock(ctx.rfp, ctx.opportunityName, ctx.clientName),
      prompt,
    }),
    sources: sourcesFromHits(hits),
  };
}

// ---------------------------------------------------------------------------
// Engine B — Strategize
// ---------------------------------------------------------------------------
export async function runStrategize(
  ctx: EngineContext & { understand?: OpportunityBrief },
) {
  const query = [
    "Aberdeen culture, human element, referral workforce, differentiators",
    ctx.understand?.painPoints?.join("; ") ?? "",
    ctx.understand?.evaluationCriteria?.join("; ") ?? "",
    ctx.rfp.sections.evaluationCriteria.slice(0, 1500),
  ]
    .filter(Boolean)
    .join("\n");
  const hits = ctx.workerModel ? [] : await cachedRetrieve(ctx.pursuitId, "strategize", query, {
    k: 8,
    docType: ["culture", "services", "credentials", "case-study"] satisfies DocType[],
  });
  const { contextText } = formatContext(hits);

  const brief = ctx.understand
    ? `PRIOR OPPORTUNITY BRIEF (JSON):\n${JSON.stringify(ctx.understand, null, 2)}\n\n`
    : "";

  const prompt = [
    brief,
    profileRuleBlock(ctx.understand?.responseProfile),
    "",
    METHOD_STRATEGIZE,
    "",
    armoryBlock(contextText),
    "",
    "TASK: Produce the WinStrategy, applying the WIN-THEME DISCIPLINE and the RESPONSE PROFILE rules above. 3-4 win themes, each anchored to the client's own words with a technical angle AND a human angle, each passing the could-a-competitor-write-this test. Weight toward the heaviest evaluation criteria from the brief. On SOW or Change order profiles, keep themes factual and delivery-focused - persuasion in a binding document is a category error. Differentiators must be grounded in Armory evidence - if you can't cite, say 'Not evidenced in Armory' rather than fabricating. Name the honest weakness and how the response handles it.",
  ].join("\n");

  return {
    stream: runEngine({
      signal: ctx.signal, workerModel: ctx.workerModel,
      schema: winStrategySchema,
      system: ABERDEEN_SYSTEM_PROMPT,
      cachedPrefix: ctx.reviewed ? reviewedBlock({...ctx,reviewed:ctx.reviewed},"strategize") : rfpBlock(ctx.rfp, ctx.opportunityName, ctx.clientName),
      prompt,
    }),
    sources: sourcesFromHits(hits),
  };
}

// ---------------------------------------------------------------------------
// Engine C — Match
// ---------------------------------------------------------------------------
export async function runMatch(
  ctx: EngineContext & { understand?: OpportunityBrief },
) {
  const query = [
    "Aberdeen case studies and prior engagements matching",
    ctx.understand?.objectives?.join("; ") ?? "",
    ctx.understand?.scope ?? "",
    ctx.rfp.sections.requirements.slice(0, 1500),
  ]
    .filter(Boolean)
    .join("\n");
  const hits = ctx.workerModel ? [] : await cachedRetrieve(ctx.pursuitId, "match", query, {
    k: 10,
    docType: ["case-study", "proposal", "credentials"] satisfies DocType[],
  });
  const { contextText } = formatContext(hits);

  const brief = ctx.understand
    ? `PRIOR OPPORTUNITY BRIEF (JSON):\n${JSON.stringify(ctx.understand, null, 2)}\n\n`
    : "";

  const prompt = [
    brief,
    profileRuleBlock(ctx.understand?.responseProfile),
    "",
    METHOD_MATCH,
    "",
    armoryBlock(contextText),
    "",
    "TASK: Produce the EvidenceMap, applying the CREDENTIAL-SELECTION DISCIPLINE above. Rank the top 1-4 Aberdeen engagements from the ARMORY CONTEXT by closeness of analog (same industry + same problem first); prefer engagements with measurable outcomes. For each match, tie the engagement to specific requirement ids (R1, R2, ...) from the prior brief. Anonymize past client names to descriptors. If some RFP requirements have no matching evidence, list them under 'gaps' honestly - never stretch an adjacent credential.",
  ].join("\n");

  return {
    stream: runEngine({
      signal: ctx.signal, workerModel: ctx.workerModel,
      schema: evidenceMapSchema,
      system: ABERDEEN_SYSTEM_PROMPT,
      cachedPrefix: ctx.reviewed ? reviewedBlock({...ctx,reviewed:ctx.reviewed},"match") : rfpBlock(ctx.rfp, ctx.opportunityName, ctx.clientName),
      prompt,
    }),
    sources: sourcesFromHits(hits),
  };
}

// ---------------------------------------------------------------------------
// Engine D — Design
// ---------------------------------------------------------------------------
export async function runDesign(
  ctx: EngineContext & {
    understand?: OpportunityBrief;
    strategize?: WinStrategy;
    match?: EvidenceMap;
  },
) {
  const query = [
    "Aberdeen delivery approach, workstreams, staffing, methodology",
    ctx.understand?.scope ?? "",
    ctx.strategize?.winThemes?.map((t) => t.title).join("; ") ?? "",
  ]
    .filter(Boolean)
    .join("\n");
  const hits = ctx.workerModel ? [] : await cachedRetrieve(ctx.pursuitId, "design", query, {
    k: 6,
    docType: ["services", "proposal", "credentials"] satisfies DocType[],
  });
  const { contextText } = formatContext(hits);

  const prior = [
    ctx.understand
      ? `PRIOR OPPORTUNITY BRIEF (compact):\n${JSON.stringify(compactUnderstand(ctx.understand), null, 2)}`
      : "",
    ctx.strategize
      ? `PRIOR WIN STRATEGY (compact):\n${JSON.stringify(compactStrategize(ctx.strategize), null, 2)}`
      : "",
    ctx.match
      ? `PRIOR EVIDENCE MAP (compact):\n${JSON.stringify(compactMatch(ctx.match), null, 2)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const prompt = [
    prior,
    "",
    profileRuleBlock(ctx.understand?.responseProfile),
    "",
    METHOD_DESIGN,
    "",
    armoryBlock(contextText),
    "",
    "TASK: Produce the SolutionBlueprint, applying the SOLUTION-SHAPE DISCIPLINE and the RESPONSE PROFILE rules above. Organize workstreams around the CLIENT'S scope areas and numbering; number deliverables D1, D2, ... and reuse those numbers in the timeline; show the client's own time commitment alongside Aberdeen's; state the seniority reasoning behind the staffing mix. Size the deliveryTimeline to whatever engagement length the RFP requests.",
  ].join("\n");

  return {
    stream: runEngine({
      signal: ctx.signal, workerModel: ctx.workerModel,
      schema: solutionBlueprintSchema,
      system: ABERDEEN_SYSTEM_PROMPT,
      cachedPrefix: ctx.reviewed ? reviewedBlock({...ctx,reviewed:ctx.reviewed},"design") : rfpBlock(ctx.rfp, ctx.opportunityName, ctx.clientName),
      prompt,
    }),
    sources: sourcesFromHits(hits),
  };
}

// ---------------------------------------------------------------------------
// Engine E — Create
// ---------------------------------------------------------------------------
export async function runCreate(
  ctx: EngineContext & {
    understand?: OpportunityBrief;
    strategize?: WinStrategy;
    match?: EvidenceMap;
    design?: SolutionBlueprint;
  },
) {
  const query = [
    "Aberdeen executive summary tone, positioning, culture, differentiators",
    ctx.strategize?.pointOfView ?? "",
    ctx.strategize?.winThemes?.map((t) => t.humanAngle).join("; ") ?? "",
  ]
    .filter(Boolean)
    .join("\n");
  const hits = ctx.workerModel ? [] : await cachedRetrieve(ctx.pursuitId, "create", query, {
    k: 6,
    docType: ["culture", "credentials", "proposal"] satisfies DocType[],
  });
  const { contextText } = formatContext(hits);

  const prior = [
    ctx.understand
      ? `OPPORTUNITY BRIEF (compact):\n${JSON.stringify(compactUnderstand(ctx.understand), null, 2)}`
      : "",
    ctx.strategize
      ? `WIN STRATEGY (compact):\n${JSON.stringify(compactStrategize(ctx.strategize), null, 2)}`
      : "",
    ctx.match
      ? `EVIDENCE MAP (compact):\n${JSON.stringify(compactMatch(ctx.match), null, 2)}`
      : "",
    ctx.design
      ? `SOLUTION BLUEPRINT (compact):\n${JSON.stringify(compactDesign(ctx.design), null, 2)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const prompt = [
    prior,
    "",
    profileRuleBlock(ctx.understand?.responseProfile),
    "",
    METHOD_CREATE,
    "",
    armoryBlock(contextText),
    "",
    "TASK: Produce the ProposalDraft — first-draft prose for the three draftSections (Executive Summary, Our Understanding, Proposed Approach) and a Why Aberdeen passage. Apply the DRAFTING DISCIPLINE and the RESPONSE PROFILE rules above. The profile decides the shape: a proposal for an RFP, a capability response for an RFI, a quote for an RFQ, a factual register for a SOW or Change order — never a 75-page proposal shape against a ten-question RFI. Executive Summary opens with 'Our understanding is that...' and leads with the human element. Weave protective framing (assumptions, out-of-scope, change control, acceptance) into the approach as how-we-work language. Match the client's brand voice — playful brand, witty summary; federal / state, formal throughout. The exports assemble the full proposal spine and slide deck from all engines' results; you do not need to enumerate the outline or the slides yourself.",
  ].join("\n");

  return {
    stream: runEngine({
      signal: ctx.signal, workerModel: ctx.workerModel,
      schema: proposalDraftSchema,
      system: ABERDEEN_SYSTEM_PROMPT,
      cachedPrefix: ctx.reviewed ? reviewedBlock({...ctx,reviewed:ctx.reviewed},"create") : rfpBlock(ctx.rfp, ctx.opportunityName, ctx.clientName),
      prompt,
      // 3 short draft sections + whyAberdeen fits comfortably in the default
      // 16k cap; earlier this needed to be 16k explicitly for outline + deck
      // fields that are no longer produced.
    }),
    sources: sourcesFromHits(hits),
  };
}
