"use client";

import { RevisionHistory } from "./revision-history";
import { LocalJobs } from "./local-jobs";
import { RunDetails } from "./run-details";
import type { StageStats } from "@/lib/engines/metrics";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  CircleDashed,
  Download,
  Loader2,
  AlertCircle,
  FileText,
  Pencil,
  Eye,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { UnderstandTab } from "@/components/tabs/understand-tab";
import { StrategizeTab } from "@/components/tabs/strategize-tab";
import { MatchTab } from "@/components/tabs/match-tab";
import { DesignTab } from "@/components/tabs/design-tab";
import { CreateTab } from "@/components/tabs/create-tab";
import { EditingProvider, useEditing } from "@/lib/editing/context";
import { cn } from "@/lib/utils";
import type { PursuitRecord } from "@/lib/pursuit/store";
import type { EngineName, EngineSource } from "@/lib/engines/run";
import type {
  OpportunityBrief,
  WinStrategy,
  EvidenceMap,
  SolutionBlueprint,
  ProposalDraft,
} from "@/lib/engines/schemas";

type EngineState<T> = {
  status: "pending" | "running" | "done" | "error";
  partial?: Partial<T>;
  result?: T;
  error?: string;
  sources?: EngineSource[];
  stats?: StageStats;
};

type RunState = {
  understand: EngineState<OpportunityBrief>;
  strategize: EngineState<WinStrategy>;
  match: EngineState<EvidenceMap>;
  design: EngineState<SolutionBlueprint>;
  create: EngineState<ProposalDraft>;
};

const INITIAL: RunState = {
  understand: { status: "pending" },
  strategize: { status: "pending" },
  match: { status: "pending" },
  design: { status: "pending" },
  create: { status: "pending" },
};

const ENGINE_LABELS: Record<EngineName, string> = {
  understand: "Understand",
  strategize: "Strategize",
  match: "Match",
  design: "Design",
  create: "Create",
};

const VALID_TABS: EngineName[] = [
  "understand",
  "strategize",
  "match",
  "design",
  "create",
];

type Checkpoint = { version: string; runId: string | null };
type SavedStep = Checkpoint & {
  results: Partial<Record<EngineName, unknown>> & { runDone: boolean; stats?: Partial<Record<EngineName, StageStats>> };
  revisions: Partial<Record<EngineName, number>>;
};
type Analysis = { busy: boolean; resume: boolean; message: string; start: () => void };

type Access = { role: string; sections: string[] };

export function Workspace({ pursuit, access, localJobs, section }: { pursuit: PursuitRecord; access?: Access; localJobs?: boolean; section?:EngineName }) {
  if (localJobs && access?.role === "owner") return <LocalJobs id={pursuit.id}>
    {(version, locked) => <WorkspaceInner section={section} key={version} pursuit={pursuit} access={access} locked={locked} />}
  </LocalJobs>;
  return (
    <WorkspaceInner section={section} pursuit={pursuit} access={access} />
  );
}

function WorkspaceInner({ pursuit, access, locked, section }: { pursuit: PursuitRecord; access?: Access; locked?: boolean; section?:EngineName }) {
  const [state, setState] = useState<RunState>(INITIAL);
  const [activeTab, setActiveTab] = useState<EngineName>("understand");
  const [revisions, setRevisions] = useState<Partial<Record<EngineName, number>>>({});
  const [runDone, setRunDone] = useState(false);

  const [checkpoint, setCheckpoint] = useState<Checkpoint>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), [pursuit.id]);

  // Pick up initial tab from URL hash (e.g., /workspace/xyz#strategize).
  // Runs after hydration so it works with SSR-rendered pages.
  useEffect(() => {
    const h = window.location.hash.replace("#", "");
    if (VALID_TABS.includes(h as EngineName)) {
      const frame = requestAnimationFrame(() => setActiveTab(h as EngineName));
      return () => cancelAnimationFrame(frame);
    }
  }, []);

  const [runError, setRunError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<null | "pptx" | "docx">(null);

  useEffect(() => {
    const es = new EventSource(`/api/analyze/${pursuit.id}/stream`);

    es.onmessage = (evt) => {
      try {
        const data = JSON.parse(evt.data) as
          | { type: "engine.start"; engine: EngineName }
          | {
              type: "engine.delta";
              engine: EngineName;
              partial: unknown;
            }
          | {
              type: "engine.done";
              revision?: number;
              stats?: StageStats;
              engine: EngineName;
              result: unknown;
            }
          | {
              type: "engine.sources";
              stats?: StageStats;
              engine: EngineName;
              sources: EngineSource[];
            }
          | { type: "engine.error"; stats?: StageStats; engine: EngineName; error: string }
          | { type: "run.done" | "run.paused"; version?: string; runId?: string | null }
          | { type: "run.error"; error: string };

        if (data.type === "engine.start") {
          setState((s) => ({
            ...s,
            [data.engine]: { status: "running" },
          }));
        } else if (data.type === "engine.delta") {
          setState((s) => ({
            ...s,
            [data.engine]: {
              ...s[data.engine],
              status: "running",
              partial: data.partial as Partial<unknown>,
            },
          }));
        } else if (data.type === "engine.done") {
          if (data.revision) setRevisions(prev => ({ ...prev, [data.engine]: data.revision }));
          setState((s) => ({
            ...s,
            [data.engine]: {
              ...s[data.engine],
              status: "done",
              partial: undefined,
              result: data.result as never,
              stats: data.stats,
            },
          }));
        } else if (data.type === "engine.sources") {
          setState((s) => ({
            ...s,
            [data.engine]: {
              ...s[data.engine],
              sources: data.sources,
              stats: data.stats,
            },
          }));
        } else if (data.type === "engine.error") {
          setState((s) => ({
            ...s,
            [data.engine]: { status: "error", error: data.error, stats: data.stats },
          }));
        } else if (data.type === "run.done" || data.type === "run.paused") {
          if (data.version) setCheckpoint({ version: data.version, runId: data.runId ?? null });
          setRunDone(data.type === "run.done");
          es.close();
        } else if (data.type === "run.error") {
          setRunError(data.error);
          es.close();
        }
      } catch (err) {
        console.error("SSE parse error", err);
      }
    };

    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) {
        setRunError("Connection closed. Retry to reconnect or sign in again.");
      }
    };

    return () => {
      es.close();
    };
  }, [pursuit.id]);

  const resume = !!checkpoint?.runId && !runDone;

  async function analyze() {
    if (active.current || !checkpoint || access?.role !== "owner") return;
    if (!confirm(resume
      ? "Resume from the next missing stage? New model requests may incur costs."
      : "Start a new analysis without Armory retrieval? The previous run is retained. Model requests may incur costs.")) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setRunError(null);
    const { signal } = controller;
    const apply = (saved: SavedStep) => {
      signal.throwIfAborted();
      const next = { ...INITIAL };
      for (const engine of VALID_TABS) {
        const result = saved.results[engine];
        if (result) Object.assign(next, { [engine]: { status: "done", result, stats: saved.results.stats?.[engine] } });
      }
      setCheckpoint({ version: saved.version, runId: saved.runId });
      setRevisions(saved.revisions);
      setState(next);
      setRunDone(saved.results.runDone);
    };
    const post = async (kind: "start" | "step", version: string): Promise<SavedStep> => {
      const res = await fetch(`/api/analyze/${pursuit.id}/stream`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, version }), signal: AbortSignal.any([signal, AbortSignal.timeout(265_000)]),
      });
      if (!res.ok) throw Error("Analysis stopped");
      return res.json();
    };
    try {
      let version = checkpoint.version;
      let completed = resume ? VALID_TABS.filter(k => state[k].result) : [];
      if (!resume) {
        setMessage("Starting analysis…");
        const fresh = await post("start", version);
        apply(fresh);
        version = fresh.version;
      }
      for (const stage of VALID_TABS) {
        if (completed.includes(stage)) continue;
        setMessage(`${completed.length}/5 saved · Running ${ENGINE_LABELS[stage]}…`);
        const saved = await post("step", version);
        if (!saved.results[stage] || saved.version === version) throw Error("No progress");
        apply(saved);
        completed = VALID_TABS.filter(k => saved.results[k]);
        version = saved.version;
      }
      setMessage("All 5 stages saved.");
    } catch {
      if (signal.aborted) return;
      // A response can be lost after commit. Re-read, never replay the POST.
      try {
        const res = await fetch(`/api/pursuit/${pursuit.id}/results`, { cache: "no-store", signal });
        if (!res.ok) throw Error("Unavailable");
        const saved: SavedStep = await res.json();
        apply(saved);
        setMessage(saved.results.runDone ? "All 5 stages saved." :
          "Analysis paused. Saved stages are shown. Check usage before continuing. An interrupted request may still be billed.");
      } catch {
        if (!signal.aborted) {
          setCheckpoint(undefined);
          setRunError("Could not verify saved progress. Reload or sign in again.");
        }
      }
    } finally {
      active.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }

  const streamedResults = useMemo(
    () => ({
      understand: state.understand.result as Record<string, unknown> | undefined,
      strategize: state.strategize.result as Record<string, unknown> | undefined,
      match: state.match.result as Record<string, unknown> | undefined,
      design: state.design.result as Record<string, unknown> | undefined,
      create: state.create.result as Record<string, unknown> | undefined,
    }),
    [state],
  );

  // A saved run is replayed one section at a time. Only its terminal event
  // distinguishes an empty pursuit from a partial or complete snapshot.
  if (access && !checkpoint && !runDone && !runError) {
    return <p role="status" className="mx-auto max-w-6xl px-6 py-12 text-sm">
      Loading saved progress…
    </p>;
  }

  return (
    <EditingProvider key={checkpoint?.runId ?? "initial"} revisions={access ? revisions : undefined} pursuitId={pursuit.id} streamedResults={streamedResults}>
      <WorkspaceBody
        pursuit={pursuit}
        access={access}
        state={state}
        streamedResults={streamedResults}
        activeTab={section??activeTab}
        setActiveTab={setActiveTab}
        runDone={runDone}
        runError={runError}
        locked={locked}
        analysis={locked === undefined && access?.role === "owner" && checkpoint ? { busy, message, resume, start: analyze } : undefined}
        exporting={exporting}
        setExporting={setExporting}
      />
    </EditingProvider>
  );
}

function WorkspaceBody({
  locked,
  access,
  pursuit,
  state,
  streamedResults,
  activeTab,
  setActiveTab,
  runDone,
  runError,
  analysis,
  exporting,
  setExporting,
}: {
  access?: Access;
  pursuit: PursuitRecord;
  state: RunState;
  streamedResults: Record<EngineName, Record<string, unknown> | undefined>;
  activeTab: EngineName;
  setActiveTab: (t: EngineName) => void;
  runDone: boolean;
  runError: string | null;
  locked?: boolean;
  analysis?: Analysis;
  exporting: null | "pptx" | "docx";
  setExporting: (v: null | "pptx" | "docx") => void;
}) {
  const { editMode, setEditMode, saveState, edits, applyRevision } = useEditing();

  // Merge streamed engine state with any user edits — edits win for engines
  // the user has touched; unedited engines pass through streamed data.
  const effectiveResults = useMemo(
    () => ({
      understand: (edits.understand ?? streamedResults.understand) as
        | OpportunityBrief
        | undefined,
      strategize: (edits.strategize ?? streamedResults.strategize) as
        | WinStrategy
        | undefined,
      match: (edits.match ?? streamedResults.match) as EvidenceMap | undefined,
      design: (edits.design ?? streamedResults.design) as
        | SolutionBlueprint
        | undefined,
      create: (edits.create ?? streamedResults.create) as
        | ProposalDraft
        | undefined,
    }),
    [edits, streamedResults],
  );

  const [maskBuyer, setMaskBuyer] = useState(false);
  const [aliases, setAliases] = useState("");
  const canMask = pursuit.clientName?.trim() || aliases.split(",").some(s => s.trim());
  const canEdit = !locked && !analysis?.busy && (!access || access.role === "owner" ||
    (access.role === "contributor" && access.sections.includes(activeTab)));
  const canExport = !locked && !analysis?.busy && (!maskBuyer || canMask) &&
    (!access || (saveState !== "error" && saveState !== "saving")) &&
    access?.role !== "reviewer" && runDone && effectiveResults.understand && effectiveResults.create;

  async function exportFile(kind: "pptx" | "docx") {
    if (!canExport) return;
    setExporting(kind);
    try {
      const options = { pursuitId: pursuit.id, maskBuyer, aliases: maskBuyer ? aliases : "" };
      let selection;
      if (access) {
        const check = await fetch(`/api/pursuit/${pursuit.id}/results`, { cache: "no-store" });
        if (!check.ok) throw Error("Draft unavailable.");
        const { version, results } = await check.json();
        if (VALID_TABS.some(key => JSON.stringify(results[key]) !== JSON.stringify(effectiveResults[key]))) {
          throw Error("The saved draft differs from this view. Wait for saves or refresh before exporting.");
        }
        selection = { ...options, version, mode: "internal" };
      }
      const res = await fetch(`/api/export/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selection ?? { ...options, results: effectiveResults }),
      });
      if (!res.ok) {
        const message = await res.json().catch(() => null);
        throw new Error(message?.error ?? "Export failed");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const encoded = res.headers.get("Content-Disposition")?.match(/filename\*=UTF-8''([^;]+)/i);
      a.download = encoded ? decodeURIComponent(encoded[1]) : "Proposal." + kind;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="flex flex-col gap-2">
            <span className="inline-flex w-fit items-center rounded-md bg-aberdeen-blue px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-white">
              Pursuit workspace
            </span>
            <h1 className="text-3xl font-bold tracking-tight text-aberdeen-blue sm:text-4xl">
              {pursuit.opportunityName ?? "Untitled opportunity"}
            </h1>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-light text-onyx/70">
              <span className="font-mono text-onyx/80">
                {pursuit.rfp.fileName}
              </span>
              <span className="text-onyx/30">·</span>
              <span>{(pursuit.rfp.charCount / 1000).toFixed(0)}K chars</span>
              <span className="text-onyx/30">·</span>
              <span className="rounded-full border border-border/70 px-2 py-0.5 text-[10px] uppercase tracking-wider text-onyx/70">
                {pursuit.rfp.jurisdiction}
              </span>
              {effectiveResults.understand?.responseProfile && (
                <>
                  <span className="text-onyx/30">·</span>
                  <span
                    className="rounded-full bg-verdigris/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-aberdeen-blue"
                    title={effectiveResults.understand.profileRationale}
                  >
                    {effectiveResults.understand.responseProfile}
                  </span>
                </>
              )}
            </p>
          </div>
          <div className="flex items-center gap-5">
            {/* Edit / read toggle */}
            <button
              type="button"
              disabled={!canEdit}
              onClick={() => setEditMode(!editMode)}
              className={cn(
                "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                editMode
                  ? "border-aberdeen-blue bg-aberdeen-blue text-white hover:bg-aberdeen-blue/90"
                  : "border-border/70 text-onyx/80 hover:border-aberdeen-blue hover:text-aberdeen-blue",
              )}
              title={
                editMode
                  ? "Exit edit mode — changes auto-save on blur"
                  : "Edit any text in the workspace"
              }
            >
              {editMode ? (
                <>
                  <Eye className="h-3.5 w-3.5" strokeWidth={2} />
                  Done editing
                </>
              ) : (
                <>
                  <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
                  Edit
                </>
              )}
            </button>
            {/* Save state indicator */}
            {editMode && <SaveIndicator saveState={saveState} />}
            <button
              type="button"
              onClick={() => exportFile("docx")}
              disabled={!canExport || exporting !== null}
              className="inline-flex items-center gap-2 border-b border-transparent pb-0.5 text-sm font-medium text-onyx/80 transition-all hover:border-onyx/50 hover:text-aberdeen-blue disabled:cursor-not-allowed disabled:opacity-40"
            >
              {exporting === "docx" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" strokeWidth={1.5} />
              )}
              Export Word
            </button>
            <button
              type="button"
              onClick={() => exportFile("pptx")}
              disabled={!canExport || exporting !== null}
              className="inline-flex items-center gap-2 border-b border-aberdeen-blue pb-0.5 text-sm font-medium text-aberdeen-blue transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
            >
              {exporting === "pptx" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" strokeWidth={1.5} />
              )}
              Export Deck
            </button>
          </div>
        </div>
        <div className="space-y-2 text-sm text-aberdeen-blue">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={maskBuyer} disabled={!!exporting}
              onChange={e => setMaskBuyer(e.target.checked)} />
            Mask the current buyer in Word and PowerPoint
          </label>
          {maskBuyer && (
            <label className="block text-xs">
              {pursuit.clientName?.trim() ? "Also mask short names and brands" : "Enter the buyer name, short names and brands"} (comma-separated)
              <input className="mt-1 block w-full rounded border p-2" value={aliases} maxLength={1000}
                disabled={!!exporting} onChange={e => setAliases(e.target.value)} />
              The title and filename become generic. Review both files for unlisted names and identifying details.
            </label>
          )}
        </div>
        {analysis && <div className="flex flex-wrap items-center gap-3 py-2">
          <button type="button" className="rounded-md bg-aberdeen-blue px-3 py-2 text-white disabled:opacity-50"
            disabled={analysis.busy || editMode || !!exporting || saveState === "saving" || saveState === "error"}
            onClick={analysis.start}>
            {analysis.busy ? "Analyzing…" : analysis.resume ? "Resume analysis" : "Start new analysis"}
          </button>
          <span role="status" aria-live="polite">{analysis.message ||
            (analysis.resume ? "Saved stages loaded. Resume to generate only the missing stages." : "")}</span>
        </div>}
        {(!access || !runError) && <RunDetails
          stages={state}
          length={pursuit.rfp.fullText.length}
          matches={state.match.result?.matches?.length}
          gaps={state.match.result?.gaps?.length}
        />}
        {runError && (
          <div className="flex items-center gap-2 rounded-md border border-jasper/40 bg-jasper/[0.04] px-3 py-2 text-sm text-jasper">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="flex-1">{runError}</span>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="shrink-0 rounded-md border border-jasper/40 bg-white px-3 py-1 text-xs font-medium text-jasper transition-colors hover:bg-jasper/10"
            >
              Retry
            </button>
          </div>
        )}
      </div>

      <Separator className="bg-border/60" />

      {access && saveState === "error" && <p role="alert">
        Save incomplete. Your local draft is still here. Finish editing and refresh revision history to check for conflicts.
      </p>}
      {access && <RevisionHistory key={activeTab} id={pursuit.id} engine={activeTab}
        canEdit={canEdit && !editMode && saveState !== "saving"}
        onApply={(revision, content) => applyRevision(activeTab, revision, content)} />}
      <Tabs
        value={activeTab}
        onValueChange={(v) => { if (access) setEditMode(false); setActiveTab(v as EngineName); }}
      >
        <TabsList className="flex h-auto w-full items-stretch justify-start gap-0 rounded-none border-b border-border/60 bg-transparent p-0">
          {(
            [
              "understand",
              "strategize",
              "match",
              "design",
              "create",
            ] as EngineName[]
          ).map((k, i) => (
            <TabsTrigger
              key={k}
              value={k}
              className="group relative flex flex-1 items-center gap-3 rounded-none border-0 bg-transparent px-4 py-4 text-left text-sm font-light text-onyx/70 shadow-none transition-colors data-[state=active]:bg-transparent data-[state=active]:text-aberdeen-blue data-[state=active]:shadow-none"
            >
              <span className="font-mono text-[11px] text-onyx/50 group-data-[state=active]:text-verdigris">
                0{i + 1}
              </span>
              <div className="flex flex-1 items-center gap-2">
                <StatusDot status={state[k].status} />
                <span className="font-medium">{ENGINE_LABELS[k]}</span>
              </div>
              <span className="absolute inset-x-0 -bottom-px h-px scale-x-0 bg-aberdeen-blue transition-transform group-data-[state=active]:scale-x-100" />
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="understand" className="mt-6">
          <UnderstandTab
            state={state.understand}
            effectiveResult={effectiveResults.understand}
          />
          <SourcesStrip sources={state.understand.sources} />
        </TabsContent>
        <TabsContent value="strategize" className="mt-6">
          <StrategizeTab
            state={state.strategize}
            effectiveResult={effectiveResults.strategize}
          />
          <SourcesStrip sources={state.strategize.sources} />
        </TabsContent>
        <TabsContent value="match" className="mt-6">
          <MatchTab
            state={state.match}
            effectiveResult={effectiveResults.match}
          />
          <SourcesStrip sources={state.match.sources} />
        </TabsContent>
        <TabsContent value="design" className="mt-6">
          <DesignTab
            state={state.design}
            effectiveResult={effectiveResults.design}
          />
          <SourcesStrip sources={state.design.sources} />
        </TabsContent>
        <TabsContent value="create" className="mt-6">
          <CreateTab
            state={state.create}
            effectiveResult={effectiveResults.create}
          />
          <SourcesStrip sources={state.create.sources} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/**
 * The Armory documents this engine actually drew on, linked to the underlying
 * SharePoint file so a reader can open the deck or proposal and validate the
 * evidence. Internal-facing: real doc names are fine here (outputs stay
 * anonymized; sources are citation metadata for the pursuit team).
 */
function SourcesStrip({ sources }: { sources?: EngineSource[] }) {
  if (!sources || sources.length === 0) return null;
  const linkable = (u: string) => u.startsWith("http");
  // Real Armory doc names can carry client names. On a public deployment they
  // must stay hidden (T5's anonymization guarantee); set
  // NEXT_PUBLIC_SOURCE_NAMES=internal on a tenant/internal deployment to show
  // them. Links always remain - the target is permission-protected SharePoint.
  const showNames = process.env.NEXT_PUBLIC_SOURCE_NAMES === "internal";
  const labelFor = (s: EngineSource, i: number) =>
    showNames ? s.docName : `Internal source ${i + 1} (${s.docType})`;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-md border border-border/60 bg-muted/30 px-3 py-2">
      <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-onyx/50">
        Sources
      </span>
      {sources.map((s, i) =>
        linkable(s.webUrl) ? (
          <a
            key={s.webUrl || s.docName}
            href={s.webUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-aberdeen-blue underline decoration-verdigris/60 underline-offset-2 hover:decoration-verdigris"
            title={`${s.docType} — opens in SharePoint (permission required)`}
          >
            <FileText className="h-3 w-3" strokeWidth={1.5} />
            {labelFor(s, i)}
          </a>
        ) : (
          <span
            key={s.webUrl || s.docName}
            className="inline-flex items-center gap-1 text-xs text-onyx/70"
            title={s.docType}
          >
            <FileText className="h-3 w-3" strokeWidth={1.5} />
            {labelFor(s, i)}
          </span>
        ),
      )}
    </div>
  );
}

function StatusDot({ status }: { status: EngineState<unknown>["status"] }) {
  if (status === "done")
    return <CheckCircle2 className="h-3.5 w-3.5 text-jade" strokeWidth={1.75} />;
  if (status === "running")
    return <Loader2 className="h-3.5 w-3.5 animate-spin text-gold" strokeWidth={1.75} />;
  if (status === "error")
    return <AlertCircle className="h-3.5 w-3.5 text-jasper" strokeWidth={1.75} />;
  return <CircleDashed className="h-3.5 w-3.5 text-onyx/30" strokeWidth={1.5} />;
}

function SaveIndicator({
  saveState,
}: {
  saveState: "idle" | "saving" | "saved" | "error";
}) {
  if (saveState === "idle") {
    return (
      <span className="text-[11px] font-medium text-onyx/50">
        Auto-saves on blur
      </span>
    );
  }
  if (saveState === "saving") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-gold">
        <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
        Saving…
      </span>
    );
  }
  if (saveState === "saved") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-jade">
        <Check className="h-3 w-3" strokeWidth={2.5} />
        Saved
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-jasper">
      <AlertCircle className="h-3 w-3" strokeWidth={2} />
      Save failed
    </span>
  );
}

// Re-exported for tab components.
export type { EngineState };
export { Card };
