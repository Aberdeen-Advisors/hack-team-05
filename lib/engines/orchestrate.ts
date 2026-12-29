import {reconcileRisks} from "./consequences";
import { NoObjectGeneratedError, type LanguageModelUsage } from "ai";
import { stageStats, type StageStats } from "./metrics";
import { pursuitModel } from "./model";
import { diagnose } from "./failure";
import type { PursuitRecord } from "@/lib/pursuit/store";
import {
  runUnderstand,
  runStrategize,
  runMatch,
  runDesign,
  runCreate,
  type EngineName,
  type EngineSource,
} from "./run";
import type {
  OpportunityBrief,
  WinStrategy,
  EvidenceMap,
  SolutionBlueprint,
  ProposalDraft,
} from "./schemas";

export type EngineEvent =
  | { type: "engine.start"; engine: EngineName }
  | {
      type: "engine.delta";
      engine: EngineName;
      partial: unknown;
    }
  | {
      type: "engine.done";
      engine: EngineName;
      result: unknown;
    }
  | {
      type: "engine.sources";
      stats?: StageStats;
      engine: EngineName;
      sources: EngineSource[];
    }
  | {
      type: "engine.error";
      stats?: StageStats;
      engine: EngineName;
      error: string;
    }
  | { type: "run.done" };

type PriorResults = Partial<{
    understand: OpportunityBrief;
    strategize: WinStrategy;
    match: EvidenceMap;
    design: SolutionBlueprint;
    create: ProposalDraft;
  }>;

function stageRunner(onEvent: (event: EngineEvent) => void | Promise<void>, resume: PriorResults, workerModel?: string) {
  return async <T>(
    engine: EngineName,
    launch: () => Promise<{
      stream: {
        partialObjectStream: AsyncIterable<unknown>;
        object: Promise<unknown>;
        usage: PromiseLike<LanguageModelUsage>;
      };
      sources: EngineSource[];
    }>,
  ): Promise<T> => {
    const cached = resume[engine];
    if (cached) return cached as T;
    await onEvent({ type: "engine.start", engine });

    const started = Date.now();
    const attempts: (LanguageModelUsage | undefined)[] = [];
    const model = workerModel ?? pursuitModel();
    for (let pass = 0; ; pass++) {
      let result: T;
      let sources: EngineSource[];
      let usage: Promise<LanguageModelUsage | undefined> | undefined;
      try {
        const response = await launch();
        sources = response.sources;
        const stream = response.stream;
        usage = Promise.resolve(stream.usage).catch(() => undefined);
        // Attach a rejection handler before consuming partial output.
        const completed = Promise.resolve(stream.object);
        void completed.catch(() => undefined);
        for await (const partial of stream.partialObjectStream) {
          await onEvent({ type: "engine.delta", engine, partial });
        }
        result = scrubCitationTokens(await completed) as T;
        if (engine === "understand") {
          const brief=result as OpportunityBrief;
          if(brief.risksAndConstraints)brief.risksAndConstraints=reconcileRisks(brief);
        }
        if (engine === "match") {
          const map = result as EvidenceMap;
          map.matches = [...map.matches].sort((a, b) => a.rank - b.rank).slice(0, 4);
        }
        attempts.push(await usage);
      } catch (err) {
        const failure = diagnose("generation", err);
        const invalid = failure.code === "unavailable" && NoObjectGeneratedError.isInstance(err);
        attempts.push(invalid ? err.usage ?? await usage : workerModel ? await usage : undefined);
        if (!workerModel && invalid && pass === 0 && err.finishReason !== "content-filter") {
          await onEvent({ type: "engine.start", engine });
          continue;
        }
        const message = engineLabel(engine) + " — " + (invalid
          ? "The response did not match the required format. Review the input and retry."
          : failure.message);
        console.warn("[pursuit] stage failed", {
          engine, operation: failure.operation, code: invalid ? "format" : failure.code,
        });
        await onEvent({ type: "engine.error", engine, error: message, stats: stageStats(model, started, attempts) });
        if (workerModel) throw new AttemptFailure(failure.code, stageStats(model, started, attempts));
        throw new Error(message);
      }
      await onEvent({ type: "engine.done", engine, result });
      await onEvent({ type: "engine.sources", engine, sources, stats: stageStats(model, started, attempts) });
      return result;
    }
  };
}

export class AttemptFailure extends Error {
  constructor(readonly code: string, readonly stats: StageStats) { super(code); }
}

// The database supplies the checkpoint. Do not accept model inputs from the browser.
export async function generateStage(pursuit: PursuitRecord, engine: EngineName, prior: PriorResults, signal: AbortSignal, workerModel?: string, reviewed?: import("../intake/review").ReviewedInput) {
  const context = { rfp: pursuit.rfp, opportunityName: pursuit.opportunityName,
    clientName: pursuit.clientName, pursuitId: pursuit.id, signal, workerModel, reviewed };
  const { understand, strategize, match, design } = prior;
  let stats: StageStats | undefined;
  const run = stageRunner(event => {
    if (event.type === "engine.sources") stats = event.stats;
  }, {}, workerModel);
  const launch = {
    understand: () => runUnderstand(context),
    strategize: () => runStrategize({ ...context, understand }),
    match: () => runMatch({ ...context, understand }),
    design: () => runDesign({ ...context, understand, strategize, match }),
    create: () => runCreate({ ...context, understand, strategize, match, design }),
  };
  const result = await run<object>(engine, launch[engine]);
  return { result, stats };
}

/**
 * Orchestrate all 5 engines with the dependency graph:
 *
 *   Understand ──┬─► Strategize ──┐
 *                └─► Match ───────┴─► Design ──► Create
 *
 * Understand runs alone first. Once it finishes, Strategize + Match run in
 * parallel. Once both finish, Design runs. Once Design finishes, Create runs.
 *
 * Every partial JSON chunk is streamed to the caller via `onEvent` so the UI can
 * render tabs progressively.
 */
export async function orchestrate(
  pursuit: PursuitRecord,
  onEvent: (event: EngineEvent) => void | Promise<void>,
  /**
   * Already-completed engine results (from the cache). Engines present here
   * are NOT re-run; their cached values feed the downstream engines. This is
   * what makes a reconnect resume the run instead of restarting it.
   */
  resume: PriorResults = {},
) {
  const base = {
    rfp: pursuit.rfp,
    opportunityName: pursuit.opportunityName,
    clientName: pursuit.clientName,
    // Passed to every engine so cachedRetrieve can persist / replay
    // per-pursuit Armory hits and avoid re-embedding on resume.
    pursuitId: pursuit.id,
  };

  const runOne = stageRunner(onEvent, resume);

  // 1) Understand
  const understand = await runOne<OpportunityBrief>("understand", () =>
    runUnderstand(base),
  );

  // 2) Strategize + Match in parallel. allSettled (not all) so a failure in
  // one engine does not abandon the other mid-stream: the survivor still
  // completes, is cached, and a refresh resumes with only the failed engine
  // left to run.
  const [strategizeSettled, matchSettled] = await Promise.allSettled([
    runOne<WinStrategy>("strategize", () =>
      runStrategize({ ...base, understand }),
    ),
    runOne<EvidenceMap>("match", () => runMatch({ ...base, understand })),
  ]);
  if (strategizeSettled.status === "rejected") throw strategizeSettled.reason;
  if (matchSettled.status === "rejected") throw matchSettled.reason;
  const strategize = strategizeSettled.value;
  const match = matchSettled.value;

  // 3) Design
  const design = await runOne<SolutionBlueprint>("design", () =>
    runDesign({ ...base, understand, strategize, match }),
  );

  // 4) Create
  const create = await runOne<ProposalDraft>("create", () =>
    runCreate({ ...base, understand, strategize, match, design }),
  );

  await onEvent({ type: "run.done" });

  return { understand, strategize, match, design, create };
}

export type OrchestrateResults = Awaited<ReturnType<typeof orchestrate>>;

function engineLabel(engine: EngineName): string {
  return engine.charAt(0).toUpperCase() + engine.slice(1);
}

/**
 * Strip internal [C#] citation tokens from every string in the engine output
 * and drop evidence arrays. The tokens map to Armory chunks the reader never
 * sees, so they're noise everywhere they're displayed.
 */
function scrubCitationTokens(input: unknown): unknown {
  if (typeof input === "string") {
    return input
      .replace(/\s*\[C\d+(?:\s*,\s*C\d+)*\]\s*/gi, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
  }
  if (Array.isArray(input)) return input.map(scrubCitationTokens);
  if (input && typeof input === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (k === "evidence") continue;
      o[k] = scrubCitationTokens(v);
    }
    return o;
  }
  return input;
}
