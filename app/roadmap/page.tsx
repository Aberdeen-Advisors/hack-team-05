import { requirePilot } from "@/lib/auth/server";
import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpenCheck,
  Building2,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  Clock3,
  Compass,
  Database,
  FileCheck2,
  Flag,
  Handshake,
  HeartPulse,
  Layers,
  Link2,
  PenLine,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Users,
  Zap,
} from "lucide-react";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Roadmap · Pursuit",
  description:
    "What the Pursuit Accelerator does today, what comes next, and how it becomes an Aberdeen production asset.",
};

/* ────────────────────────────────────────────────────────────────────────────
 * Data. Everything below renders from these arrays, so updating the roadmap
 * is a content edit, not a layout edit.
 * ──────────────────────────────────────────────────────────────────────────── */

type PhaseKey = "now" | "next" | "later";

type IconType = React.ComponentType<{
  className?: string;
  strokeWidth?: number;
}>;

type Phase = {
  key: PhaseKey;
  label: string;
  title: string;
  /** One plain sentence: what this phase means for Aberdeen. */
  meaning: string;
  Icon: IconType;
};

type Capability = {
  phase: PhaseKey;
  Icon: IconType;
  title: string;
  /** One or two plain sentences: what the user gets. */
  outcome: string;
  /** Who asked for it, if anyone. */
  answers?: string;
};

type Ask = {
  source: "Judge" | "Leadership";
  ask: string;
  status: "done" | "next" | "later";
  how: string;
};

const PHASES: Phase[] = [
  {
    key: "now",
    label: "Now",
    title: "Live today",
    meaning:
      "Upload a client request and get an edited, on-brand Word draft and deck in under an hour.",
    Icon: CheckCircle2,
  },
  {
    key: "next",
    label: "Next",
    title: "Pilot with a live pursuit team",
    meaning:
      "Add a strategy check at intake, point the tool at Aberdeen's own evidence and partner history, add a reviewer's quality check, and let a team work one pursuit together.",
    Icon: CircleDashed,
  },
  {
    key: "later",
    label: "Future releases",
    title: "An Aberdeen production asset",
    meaning:
      "Run it inside Aberdeen's own systems, measure its effect on the pipeline, and keep the evidence library current.",
    Icon: Rocket,
  },
];

const CAPABILITIES: Capability[] = [
  // ── Now (most impactful first) ───────────────────────────────────────────
  {
    phase: "now",
    Icon: PenLine,
    title: "Edit before export",
    outcome:
      "Edit any section on screen. Changes save automatically, and the Word and deck exports use what you approved.",
    answers: "Judge: edit and refine before exporting",
  },
  {
    phase: "now",
    Icon: BookOpenCheck,
    title: "Aberdeen's playbook in every step",
    outcome:
      "Win themes, credentials, and the solution follow Aberdeen's Client Response Playbook, so drafts sound like Aberdeen, not a generic vendor.",
    answers: "Judge: win themes felt generic",
  },
  {
    phase: "now",
    Icon: Link2,
    title: "Sources behind every claim",
    outcome:
      "Each tab lists the Aberdeen documents it used. Once the library is synced from SharePoint, each source links to the file. Today they show as anonymized labels.",
    answers: "Judge: link to the underlying decks",
  },
  {
    phase: "now",
    Icon: ClipboardCheck,
    title: "Eight kinds of request, not just RFPs",
    outcome:
      "RFP, RFI, RFQ, questionnaire, SOW, change order, capability request, or discussion paper: the tool recognises which one arrived and shapes the response to match.",
  },
  {
    phase: "now",
    Icon: Flag,
    title: "Flags, never guesses",
    outcome:
      "If only a person can supply a fact, such as rates or named staff, the draft flags it with an owner instead of making it up.",
  },
  {
    phase: "now",
    Icon: Zap,
    title: "Faster and about half the cost",
    outcome:
      "A full run now costs about half what it did and finishes within the hosting time limit.",
    answers: "Judge: some steps took a long time",
  },
  {
    phase: "now",
    Icon: FileCheck2,
    title: "Exports follow the proposal structure",
    outcome:
      "The Word document follows Aberdeen's standard twelve-section proposal. Change the standard and the document follows.",
  },
  {
    phase: "now",
    Icon: RefreshCw,
    title: "Runs that survive the browser",
    outcome:
      "Close the tab or refresh mid-run and the work picks up where it left off. Opening the link twice never restarts it.",
  },
  {
    phase: "now",
    Icon: Layers,
    title: "One tool, two teams",
    outcome:
      "Team 5's workspace and exports now run Team 3's method, so the experience and the discipline ship together.",
  },
  // ── Next ─────────────────────────────────────────────────────────────────
  {
    phase: "next",
    Icon: Compass,
    title: "A strategy check before you pursue",
    outcome:
      "Before drafting starts, the tool checks the opportunity against Aberdeen's strategy: ideal client profile, financial goals, and the target industries of private equity, technology, healthcare, retail, CPG, and telecom. Anything outside them is flagged, so a newer BD user can decide before investing a week. Each pursuit is marked ICP-aligned or opportunistic to keep the mix near 70/30.",
    answers: "Leadership: a guardrail for opportunity pursuit",
  },
  {
    phase: "next",
    Icon: Database,
    title: "Aberdeen's evidence and partner library",
    outcome:
      "Switch the live library from the original general Armory to the curated pursuit corpus, and add a central record of teaming partners that have served clients alongside Aberdeen, replacing history now scattered across partner folders.",
    answers: "Leadership: a teaming-partner library",
  },
  {
    phase: "next",
    Icon: ShieldCheck,
    title: "A reviewer's quality check",
    outcome:
      "A final step reads the draft like a proposal reviewer: every requirement covered, voice slips, and unsupported claims. It returns ready or not ready, with a fix list.",
    answers: "Benchmark: coverage and specificity are where drafts lose points",
  },
  {
    phase: "next",
    Icon: Users,
    title: "Built for the whole pursuit team",
    outcome:
      "A library of pursuits, an open-items checklist with owners, a reviewer hand-off, and the ability to re-run one step after an edit.",
    answers: "Judge: pursuits are a team sport",
  },
  // ── Future releases ──────────────────────────────────────────────────────
  {
    phase: "later",
    Icon: Building2,
    title: "Inside Aberdeen's own systems",
    outcome:
      "Move from public hosting into Aberdeen's Azure tenant behind single sign-on, reading SharePoint under each user's own permissions.",
    answers: "Judge: SharePoint integration, permission and security controls",
  },
  {
    phase: "later",
    Icon: BarChart3,
    title: "Pipeline numbers, not hours saved",
    outcome:
      "Time from request to submission, and how the pursued mix tracks against the 70/30 target.",
  },
  {
    phase: "later",
    Icon: Handshake,
    title: "Partner recommendations",
    outcome:
      "Using the partner library, suggest partners and contacts for an adjacent need such as cybersecurity testing, or pass an opportunity to the right firm when Aberdeen isn't the fit. Being assessed with the AI Center of Excellence.",
    answers: "Leadership: grow the network and support partnership-led work",
  },
  {
    phase: "later",
    Icon: HeartPulse,
    title: "A healthy evidence library",
    outcome:
      "A view of verified versus unverified credentials, stale entries, and sign-off owners, so the library improves with every pursuit.",
    answers: "Judge: who curates the corpus and how",
  },
];

/** Every ask from the judges' scorecards and from leadership since, and where each stands. */
const ASKS: Ask[] = [
  {
    source: "Judge",
    ask: "Win themes felt generic across RFPs",
    status: "done",
    how: "Every theme is now built around the client's own words.",
  },
  {
    source: "Judge",
    ask: "Edit and refine before exporting to Word or PowerPoint",
    status: "done",
    how: "Edit on every tab; exports use the edited copy.",
  },
  {
    source: "Judge",
    ask: "Some steps took a long time",
    status: "done",
    how: "Runs are faster, cheaper, and resume instead of restarting.",
  },
  {
    source: "Judge",
    ask: "Link directly to the underlying decks",
    status: "next",
    how: "Sources are listed today; links switch on once the library is synced from SharePoint.",
  },
  {
    source: "Leadership",
    ask: "A strategy check before pursuing an opportunity",
    status: "next",
    how: "Intake check against ideal client profile, target industries, and the 70/30 mix.",
  },
  {
    source: "Leadership",
    ask: "A library of teaming partners, with recommendations later",
    status: "next",
    how: "The library lands with the curated corpus; recommendations are being assessed.",
  },
  {
    source: "Judge",
    ask: "Pursuits are a team sport",
    status: "next",
    how: "Shared pursuits, owner checklist, reviewer hand-off.",
  },
  {
    source: "Judge",
    ask: "Who curates the corpus, and how is it governed",
    status: "next",
    how: "Curated corpus goes live next; the health view follows.",
  },
  {
    source: "Judge",
    ask: "SharePoint integration, permission and security controls",
    status: "later",
    how: "Deployment inside Aberdeen's tenant behind single sign-on.",
  },
];

/* ────────────────────────────────────────────────────────────────────────────
 * Page
 * ──────────────────────────────────────────────────────────────────────────── */

export const dynamic = 'force-dynamic';

export default async function RoadmapPage() {
  const pilot = await requirePilot();
  const counts = {
    now: CAPABILITIES.filter((c) => c.phase === "now").length,
    next: CAPABILITIES.filter((c) => c.phase === "next").length,
    later: CAPABILITIES.filter((c) => c.phase === "later").length,
  };

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader name={pilot.displayName} />

      {/* ─── HERO ─────────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden bg-aberdeen-blue">
        <div className="mx-auto w-full max-w-6xl px-6 py-14 sm:py-16">
          <span className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-white">
            <Rocket className="h-3 w-3" strokeWidth={1.75} />
            Roadmap
          </span>
          <h1 className="mt-4 max-w-3xl text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Where the Pursuit Accelerator stands, and what comes next
          </h1>
          <p className="mt-4 max-w-2xl text-sm font-light leading-relaxed text-white/75 sm:text-base">
            Two hackathon teams built the same idea from different ends: one
            the experience, one the method. The combined tool ships both. Here
            is what works today, what a pilot team gets next, and what makes it
            an Aberdeen production asset.
          </p>

          {/* Stat tiles */}
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <StatTile value={counts.now} label="capabilities live today" tone="jade" />
            <StatTile value={counts.next} label="landing in the pilot" tone="gold" />
            <StatTile value={counts.later} label="on the path to production" tone="verdigris" />
            <StatTile value={0} label="invented credentials in benchmark runs" tone="white" />
          </div>
        </div>
      </section>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 pb-20">
        {/* ─── JOURNEY TRACK ─────────────────────────────────────────── */}
        <section className="mt-12">
          <SectionLabel>Three steps</SectionLabel>
          <ol className="relative mt-6 grid gap-6 md:grid-cols-3">
            {/* connector line, desktop only */}
            <div
              aria-hidden
              className="absolute left-0 right-0 top-7 hidden h-px bg-gradient-to-r from-jade via-gold to-verdigris md:block"
            />
            {PHASES.map((phase, i) => (
              <PhaseStep key={phase.key} phase={phase} index={i} />
            ))}
          </ol>
        </section>

        {/* ─── CAPABILITIES BY PHASE ─────────────────────────────────── */}
        {PHASES.map((phase) => {
          const items = CAPABILITIES.filter((c) => c.phase === phase.key);
          return (
            <section key={phase.key} className="mt-14" id={phase.key}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-semibold text-aberdeen-blue">
                  <PhaseDot phase={phase.key} />
                  <span className="text-onyx/50">{phase.label} ·</span>{" "}
                  {phase.title}
                </h2>
                <span className="text-xs font-light text-onyx/60">
                  {items.length} {items.length === 1 ? "capability" : "capabilities"}
                </span>
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((c) => (
                  <CapabilityCard key={c.title} item={c} />
                ))}
              </div>
            </section>
          );
        })}

        {/* ─── ASKS ──────────────────────────────────────────────────── */}
        <section className="mt-16">
          <SectionLabel>What we were asked for, and where each stands</SectionLabel>
          <p className="mt-2 max-w-2xl text-sm font-light leading-relaxed text-onyx/70">
            Every ask from the hackathon judges and from leadership since.
          </p>
          <div className="mt-5 overflow-hidden rounded-xl border border-border/60">
            <ul className="divide-y divide-border/60">
              {ASKS.map((a) => (
                <li
                  key={a.ask}
                  className="grid gap-2 bg-background px-4 py-3 sm:grid-cols-[minmax(0,1.2fr)_auto_minmax(0,1.4fr)] sm:items-center sm:gap-4 sm:px-5"
                >
                  <div className="flex flex-col gap-1">
                    <span
                      className={`w-fit rounded px-1.5 py-px text-[9px] font-semibold uppercase tracking-[0.12em] ${
                        a.source === "Leadership"
                          ? "bg-aberdeen-blue/10 text-aberdeen-blue"
                          : "bg-onyx/[0.06] text-onyx/60"
                      }`}
                    >
                      {a.source}
                    </span>
                    <p className="text-sm font-medium text-aberdeen-blue">
                      &ldquo;{a.ask}&rdquo;
                    </p>
                  </div>
                  <StatusChip status={a.status} />
                  <p className="text-sm font-light leading-relaxed text-onyx/75">
                    {a.how}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ─── CTA ───────────────────────────────────────────────────── */}
        <section className="mt-16 rounded-2xl border border-border/60 bg-aberdeen-blue/[0.03] p-6 sm:flex sm:items-center sm:justify-between sm:p-8">
          <div>
            <h2 className="text-lg font-semibold text-aberdeen-blue">
              See it on a real request
            </h2>
            <p className="mt-1 max-w-xl text-sm font-light leading-relaxed text-onyx/70">
              Upload an RFP, RFI, or SOW and watch the five steps run. Nothing
              here is a mock-up.
            </p>
          </div>
          <Link
            href="/#launch"
            className="mt-4 inline-flex items-center gap-2 rounded-md bg-aberdeen-blue px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-aberdeen-blue/90 sm:mt-0"
          >
            Start a pursuit
            <ArrowRight className="h-4 w-4" strokeWidth={2} />
          </Link>
        </section>
      </main>

      <footer className="border-t border-border/60 bg-background">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-2 px-6 py-8 text-xs font-light text-onyx/60">
          <span>
            Built for the Aberdeen hackathon by hack-team-03 &amp; hack-team-05
            · the combined final-round build
          </span>
          <span className="font-mono">v0.4</span>
        </div>
      </footer>
    </div>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
 * Pieces
 * ──────────────────────────────────────────────────────────────────────────── */

const TONE = {
  now: {
    ring: "border-jade/40",
    disk: "bg-jade text-white",
    chip: "bg-jade/10 text-jade",
    bar: "bg-jade",
    label: "Live",
  },
  next: {
    ring: "border-gold/60",
    disk: "bg-gold text-aberdeen-blue",
    chip: "bg-gold/20 text-onyx",
    bar: "bg-gold",
    label: "Next",
  },
  later: {
    ring: "border-verdigris/50",
    disk: "bg-verdigris text-white",
    chip: "bg-verdigris/15 text-verdigris",
    bar: "bg-verdigris",
    label: "Future",
  },
} as const;

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-verdigris">
      {children}
    </h2>
  );
}

function StatTile({
  value,
  label,
  tone,
}: {
  value: number | string;
  label: string;
  tone: "jade" | "gold" | "verdigris" | "white";
}) {
  const color =
    tone === "jade"
      ? "text-jade"
      : tone === "gold"
        ? "text-gold"
        : tone === "verdigris"
          ? "text-verdigris"
          : "text-white";
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
      <p className={`text-3xl font-bold tracking-tight ${color}`}>{value}</p>
      <p className="mt-1 text-xs font-light leading-snug text-white/70">
        {label}
      </p>
    </div>
  );
}

function PhaseDot({ phase }: { phase: PhaseKey }) {
  return (
    <span
      className={`inline-block h-2.5 w-2.5 rounded-full ${TONE[phase].bar}`}
      aria-hidden
    />
  );
}

function PhaseStep({ phase, index }: { phase: Phase; index: number }) {
  const t = TONE[phase.key];
  return (
    <li className="relative flex flex-col">
      <a href={`#${phase.key}`} className="group flex flex-col">
        <div className="flex items-center gap-3">
          <div
            className={`relative z-10 flex h-14 w-14 shrink-0 items-center justify-center rounded-full ${t.disk} shadow-[0_12px_24px_-12px_rgba(0,0,0,0.35)] ring-4 ring-background`}
          >
            <phase.Icon className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <div className="flex flex-col">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-onyx/50">
              {String(index + 1).padStart(2, "0")} · {phase.label}
            </span>
            <span className="text-base font-semibold text-aberdeen-blue group-hover:underline">
              {phase.title}
            </span>
          </div>
        </div>
        <p className="mt-3 text-sm font-light leading-relaxed text-onyx/75">
          {phase.meaning}
        </p>
      </a>
    </li>
  );
}

function CapabilityCard({ item }: { item: Capability }) {
  const t = TONE[item.phase];
  return (
    <article
      className={`flex flex-col rounded-xl border ${t.ring} bg-background p-5 transition-shadow hover:shadow-[0_16px_30px_-20px_rgba(9,55,95,0.45)]`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-aberdeen-blue/[0.06] text-aberdeen-blue">
          <item.Icon className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${t.chip}`}
        >
          {t.label}
        </span>
      </div>
      <h3 className="mt-3 text-sm font-semibold leading-snug text-aberdeen-blue">
        {item.title}
      </h3>
      <p className="mt-1.5 flex-1 text-sm font-light leading-relaxed text-onyx/80">
        {item.outcome}
      </p>
      {item.answers && (
        <p className="mt-3 border-t border-border/60 pt-2 text-xs italic leading-snug text-verdigris">
          ↳ {item.answers}
        </p>
      )}
    </article>
  );
}

function StatusChip({ status }: { status: Ask["status"] }) {
  const map = {
    done: { cls: "bg-jade/10 text-jade", Icon: CheckCircle2, label: "Done" },
    next: { cls: "bg-gold/20 text-onyx", Icon: CircleDashed, label: "Next" },
    later: { cls: "bg-verdigris/15 text-verdigris", Icon: Clock3, label: "Future" },
  } as const;
  const m = map[status];
  return (
    <span
      className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${m.cls}`}
    >
      <m.Icon className="h-3 w-3" strokeWidth={2} />
      {m.label}
    </span>
  );
}
