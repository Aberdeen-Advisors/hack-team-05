import PptxGenJS from "pptxgenjs";
import { brand } from "@/lib/branding";
import type {
  OpportunityBrief,
  WinStrategy,
  EvidenceMap,
  SolutionBlueprint,
} from "@/lib/engines/schemas";

import { deliverablesFor, referenceRequirements, REFERENCE_CHECK } from "./requirements";
import { EMPTY_SEARCH, prepareExport, type Results } from "./claims";

const BLUE = brand.colors.aberdeenBlue.replace("#", "");
const TEAL = brand.colors.verdigris.replace("#", "");
const ONYX = brand.colors.onyx.replace("#", "");
const WHITE = "FFFFFF";
const JADE = brand.colors.jade.replace("#", "");

const FONT = "Poppins";

/**
 * Build the executive deck.
 * Design principles: one idea per slide, big typography, section dividers,
 * visual layouts (columns / tiles / timeline) instead of paragraphs.
 * Inspired by Aberdeen's own "Case for Digital Transformation" deck.
 */
export async function buildDeck(args: {
  opportunityName?: string;
  results: Results;
}): Promise<Buffer> {
  const { opportunityName } = args;
  const results = prepareExport(args.results);
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = `${brand.companyName} — ${opportunityName ?? "Pursuit Deck"}`;
  pptx.author = brand.companyName;
  pptx.company = brand.companyName;

  // ── Slide master (used for all content slides) ─────────────────────
  pptx.defineSlideMaster({
    title: "ABERDEEN",
    background: { color: WHITE },
    objects: [
      { rect: { x: 0, y: 0, w: 0.22, h: 7.5, fill: { color: TEAL } } },
      { rect: { x: 0, y: 7.15, w: 13.333, h: 0.35, fill: { color: BLUE } } },
      {
        text: {
          text: `${brand.companyName}  ·  ${brand.productName}`,
          options: {
            x: 0.5,
            y: 7.2,
            w: 8,
            h: 0.3,
            fontFace: FONT,
            fontSize: 10,
            color: WHITE,
          },
        },
      },
    ],
  });

  // ── Cover ──────────────────────────────────────────────────────────
  cover(pptx, opportunityName, results.understand?.clientDescriptor);

  let section = 1;
  const withSection = (label: string, run: () => void) => {
    sectionDivider(pptx, section, label);
    section += 1;
    run();
  };

  // Deck order follows the spine's "deck variant" from
  // method/aberdeen-pursuit/references/proposal-spine.md:
  //   client's problem → what we heard → approach → team →
  //   proof → timeline → commercials → what happens next.

  // ── 1. Our Understanding (their problem, in their words) ─────────
  if (results.understand) {
    withSection("Our Understanding", () => {
      understandingSlide(pptx, results.understand!);
      const brief = results.understand!;
      const risks = brief.risksAndConstraints ?? [];
      const mandatory = (brief.requirements ?? [])
        .filter(row => row.mandatory && row.responseAction === "Acknowledge / Confirm")
        .map(row => row.requirement);
      requirementSlides(pptx, "Additional client requirements",
        [...new Set([...risks, ...mandatory])].filter(line => !openingRisks(brief).includes(line)));
    });
  }

  // ── 2. What we heard (win themes shaped to the client's problem) ─
  if (results.strategize?.winThemes?.length) {
    withSection("What We Heard", () => {
      results.strategize!.winThemes!.forEach((t, i) => winThemeSlide(pptx, t, i));
    });
  }

  // ── 3. Approach ──────────────────────────────────────────────────
  if (results.design?.workstreams?.length) {
    withSection("Our Approach", () => {
      approachSlide(pptx, results.design!);
    });
  }

  const { rows, warnings } = deliverablesFor(results.understand);
  requirementSlides(pptx, "Required deliverables", [
    ...rows.map(row => row.id ? row.id + " — " + row.title : row.title),
    ...warnings,
  ]);

  // ── 4. Team ──────────────────────────────────────────────────────
  if (results.design) {
    withSection("The Team", () => {
      teamSlide(pptx, results.design!);
    });
  }

  // ── 5. Proof (relevant experience) ───────────────────────────────
  if (results.match?.matches?.length) {
    withSection("Proof", () => {
      results.match!.matches!.slice(0, 3).forEach((m, i) =>
        matchSlide(pptx, m, i),
      );
    });
  } else if (results.match?.matches?.length === 0) {
    const slide = pptx.addSlide({ masterName: "ABERDEEN" });
    contentTitle(slide, "Relevant experience", "Evidence review needed", EMPTY_SEARCH);
    bottomBanner(slide, "[NEEDS INPUT] Practice lead to verify relevant examples before use.");
  }

  const references = referenceRequirements(results.understand);
  if (references.length) {
    requirementSlides(pptx, "Client references", [
      ...references, "[NEEDS INPUT] Relationship owner to " + REFERENCE_CHECK + ".",
    ]);
  }

  // ── 6. Timeline (post-award delivery) ────────────────────────────
  if (results.design?.deliveryTimeline?.length) {
    withSection("Timeline", () => {
      timelineSlides(pptx, results.design!.deliveryTimeline);
    });
  }

  // ── 7. Commercials placeholder ───────────────────────────────────
  withSection("Commercials", () => {
    commercialsSlide(pptx);
  });

  // ── 8. Why Aberdeen / human element ──────────────────────────────
  withSection("Why Aberdeen", () => {
    humanElementSlide(pptx, results.create?.whyAberdeen);
  });

  // ── Closer — What happens next ───────────────────────────────────
  closer(pptx);

  return (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
}

// ═══════════════════════════════════════════════════════════════════
// Slide builders
// ═══════════════════════════════════════════════════════════════════

function cover(
  pptx: PptxGenJS,
  title: string | undefined,
  descriptor: string | undefined,
) {
  const s = pptx.addSlide();
  s.background = { color: BLUE };

  // Right-side teal wash
  s.addShape("rect", {
    x: 8,
    y: 0,
    w: 5.333,
    h: 7.5,
    fill: { color: TEAL, transparency: 60 },
  });
  // Teal accent triangle (echoes the logo mark)
  s.addShape("triangle", {
    x: 9.5,
    y: 1.2,
    w: 2.5,
    h: 2.8,
    fill: { color: TEAL, transparency: 40 },
    line: { color: TEAL, width: 0 },
  });

  s.addText(brand.productName.toUpperCase(), {
    x: 0.7,
    y: 2.5,
    w: 8,
    h: 0.4,
    fontFace: FONT,
    fontSize: 12,
    color: TEAL,
    charSpacing: 8,
    bold: true,
  });
  s.addText(title ?? "Pursuit Deck", {
    x: 0.7,
    y: 2.95,
    w: 8,
    h: 2.2,
    fontFace: FONT,
    fontSize: 42,
    color: WHITE,
  });
  if (descriptor) {
    s.addText(descriptor, {
      x: 0.7,
      y: 5.0,
      w: 8,
      h: 0.6,
      fontFace: FONT,
      fontSize: 16,
      color: TEAL,
      italic: true,
    });
  }
  s.addText(brand.companyName.toUpperCase(), {
    x: 0.7,
    y: 6.7,
    w: 6,
    h: 0.4,
    fontFace: FONT,
    fontSize: 11,
    color: WHITE,
    charSpacing: 8,
  });
}

function sectionDivider(pptx: PptxGenJS, n: number, label: string) {
  const s = pptx.addSlide();
  s.background = { color: BLUE };

  // Huge translucent section number
  s.addText(String(n).padStart(2, "0"), {
    x: 0.5,
    y: 0.8,
    w: 8,
    h: 5.5,
    fontFace: FONT,
    fontSize: 380,
    color: TEAL,
    transparency: 70,
    bold: false,
  });

  s.addText("SECTION", {
    x: 6,
    y: 3.1,
    w: 7,
    h: 0.4,
    fontFace: FONT,
    fontSize: 12,
    color: TEAL,
    charSpacing: 8,
    bold: true,
  });
  s.addText(label, {
    x: 6,
    y: 3.6,
    w: 7,
    h: 1.4,
    fontFace: FONT,
    fontSize: 44,
    color: WHITE,
  });

  // Bottom teal underline
  s.addShape("line", {
    x: 6,
    y: 5.2,
    w: 3,
    h: 0,
    line: { color: TEAL, width: 2 },
  });
}

function contentTitle(
  s: PptxGenJS.Slide,
  eyebrow: string,
  title: string,
  subtitle?: string,
) {
  s.addText(eyebrow.toUpperCase(), {
    x: 0.6,
    y: 0.35,
    w: 12,
    h: 0.3,
    fontFace: FONT,
    fontSize: 10,
    color: TEAL,
    charSpacing: 6,
    bold: true,
  });
  s.addText(title, {
    x: 0.6,
    y: 0.65,
    w: 12,
    h: 0.85,
    fontFace: FONT,
    fontSize: 28,
    color: BLUE,
    bold: true,
  });
  if (subtitle) {
    s.addText(subtitle, {
      x: 0.6,
      y: 1.5,
      w: 12,
      h: 0.5,
      fontFace: FONT,
      fontSize: 13,
      color: ONYX,
      italic: false,
    });
  }
  s.addShape("line", {
    x: 0.6,
    y: subtitle ? 2.0 : 1.55,
    w: 1.2,
    h: 0,
    line: { color: TEAL, width: 3 },
  });
}

/**
 * Colored header bar at the top of a column tile. Mimics the "Improved Clinical
 * Care" / "Enhanced Staff Satisfaction" style bars from the Aberdeen decks.
 */
function columnHeader(
  s: PptxGenJS.Slide,
  x: number,
  y: number,
  w: number,
  label: string,
  color: string,
) {
  s.addShape("rect", {
    x,
    y,
    w,
    h: 0.45,
    fill: { color },
    line: { color, width: 0 },
  });
  s.addText(label.toUpperCase(), {
    x: x + 0.15,
    y,
    w: w - 0.3,
    h: 0.45,
    fontFace: FONT,
    fontSize: 12,
    color: WHITE,
    bold: true,
    charSpacing: 6,
    valign: "middle",
  });
}

/**
 * Teal chevron banner across the bottom of the slide with a key message.
 * Modeled on the "Enable clinicians to spend more time on patients" pattern.
 */
function bottomBanner(s: PptxGenJS.Slide, text: string) {
  s.addShape("chevron", {
    x: -0.3,
    y: 6.55,
    w: 13.7,
    h: 0.6,
    fill: { color: TEAL },
    line: { color: TEAL, width: 0 },
  });
  s.addText(text, {
    x: 0.5,
    y: 6.55,
    w: 12,
    h: 0.6,
    fontFace: FONT,
    fontSize: 14,
    color: WHITE,
    bold: true,
    valign: "middle",
  });
}

function requirementSlides(pptx: PptxGenJS, title: string, lines: string[]) {
  for (let start = 0; start < lines.length; start += 5) {
    const slide = pptx.addSlide({ masterName: "ABERDEEN" });
    contentTitle(slide, "Client requirements", start ? title + " (continued)" : title);
    lines.slice(start, start + 5).forEach((text, index) => {
      slide.addText(text, {
        x: 0.65, y: 1.65 + index * 1.05, w: 11.9, h: 0.95,
        fontFace: FONT, fontSize: 15, fit: "shrink", valign: "middle",
        color: text.startsWith("[NEEDS INPUT]") ? "92400E" : ONYX,
      });
    });
  }
}

// Budget the opening slide’s risk column before laying out the banner. Overflow
// stays in the additional requirements slides, never clipped mid-sentence.
function openingRisks(u:OpportunityBrief){
  const visible:string[]=[];
  let length=0;
  for(const risk of (u.risksAndConstraints??[]).slice(0,4)){
    if(length+risk.length>660 && visible.length)break;
    visible.push(risk);
    length+=risk.length;
  }
  return visible;
}

function understandingSlide(pptx: PptxGenJS, u: OpportunityBrief) {
  const s = pptx.addSlide({ masterName: "ABERDEEN" });
  contentTitle(
    s,
    "Understand",
    "What this program actually needs",
    u.clientDescriptor
      ? `For ${u.clientDescriptor.replace(/\.$/, "")}.`
      : undefined,
  );

  const objs = (u.objectives ?? []).slice(0, 4);
  const pains = (u.painPoints ?? []).slice(0, 4);
  const risks = openingRisks(u);

  const y0 = 2.3;
  const colW = 4.05;
  const gap = 0.2;
  const startX = 0.6;
  const cols: [string, string, string[]][] = [
    ["Objectives", BLUE, objs],
    ["Pain points", TEAL, pains],
    ["Risks & constraints", "DB504A", risks],
  ];

  cols.forEach(([label, color, items], idx) => {
    const x = startX + idx * (colW + gap);
    columnHeader(s, x, y0, colW, label, color);
    const bulletItems = items.map((t) => ({
      text: t,
      options: {
        bullet: { code: "25A0" },
        color: ONYX,
      },
    }));
    const density=items.join(" ").length;
    s.addText(bulletItems, {
      x,
      y: y0 + 0.6,
      w: colW,
      h: 3.42,
      margin: [0.04,0.06,0.04,0.06],
      fontFace: FONT,
      fontSize: density>540 ? 10.5 : density>460 ? 11.5 : 12,
      fit: "shrink",
      color: ONYX,
      paraSpaceAfter: density>460 ? 3 : 5,
      valign: "top",
    });
  });

  // Keep qualifiers intact. Prefer an objective not already in the columns
  // when the full scope would overflow the two-line banner.
  const summary = [u.scope, ...(u.objectives ?? []).slice(4), ...objs]
    .map(line => line?.replace(/\s+/g, " ").trim())
    .find(line => line && line.length <= 160 && !/(?:…|\.{3})$/.test(line));
  bottomBanner(s, summary || "Use the client’s objectives and constraints to evaluate each option.");
}

function shorten(s: string, max: number) {
  const clean = s.replace(/\s+/g, " ").trim();
  return clean.length <= max ? clean : clean.slice(0, max - 1).trimEnd() + "…";
}

function winThemeSlide(
  pptx: PptxGenJS,
  theme: WinStrategy["winThemes"][number],
  index: number,
) {
  const n = String(index + 1).padStart(2, "0");
  const angles = [theme.humanAngle, theme.technicalAngle];
  // Keep the two sides of the argument together. Balance overflow across pages.
  const pages = Math.max(1, ...angles.map(a => Math.ceil((a?.bullets?.length ?? 0) / 3)));
  for (let page = 0; page < pages; page++) {
    const s = pptx.addSlide({ masterName: "ABERDEEN" });
    const label = pages > 1 ? `  /  Part ${page + 1} of ${pages}` : "";
    contentTitle(s, `Win Theme ${n}${label}`, theme.title ?? "");
    angles.forEach((angle, side) => {
      const bullets = angle?.bullets ?? [];
      const cut = (part: number) => Math.ceil(part * bullets.length / pages);
      const x = side ? 6.9 : 0.6;
      const color = side ? BLUE : TEAL;
      columnHeader(s, x, 2.2, 6.1, side ? "The technical approach" : "The human element", color);
      angleColumnBody(s, {
        x, y: 2.75, w: 6.1, h: 3.6, accentColor: color,
        summary: angle?.summary, bullets: bullets.slice(cut(page), cut(page + 1)),
      });
    });
    bottomBanner(s, `Win theme ${n} — ${theme.title ?? ""}`);
  }
}

function angleColumnBody(
  s: PptxGenJS.Slide,
  args: {
    x: number;
    y: number;
    w: number;
    h: number;
    accentColor: string;
    summary?: string;
    bullets?: Array<{ headline?: string; body?: string } | undefined>;
  },
) {
  const { x, y, w, accentColor, summary, bullets } = args;

  // Summary sentence in bold blue
  if (summary) {
    s.addText(summary, {
      x,
      y,
      w,
      h: 0.85,
      fit: "shrink",
      fontFace: FONT,
      fontSize: 14,
      color: BLUE,
      bold: true,
    });
  }

  // Bulleted headline: body rows
  const start = y + 0.95;
  const rowH = (args.h - 0.95) / Math.max(1, bullets?.length ?? 0);
  (bullets ?? []).forEach((b, i) => {
    const rowY = start + i * rowH;
    // teal/blue square bullet
    s.addShape("rect", {
      x: x + 0.05,
      y: rowY + 0.15,
      w: 0.1,
      h: 0.1,
      fill: { color: accentColor },
      line: { color: accentColor, width: 0 },
    });
    s.addText(
      [
        {
          text: b?.headline ? `${b.headline}: ` : "",
          options: {
            fontFace: FONT,
            fontSize: 11,
            color: BLUE,
            bold: true,
          },
        },
        {
          text: b?.body ?? "",
          options: {
            fontFace: FONT,
            fontSize: 11,
            color: ONYX,
            bold: false,
          },
        },
      ],
      {
        x: x + 0.28,
        y: rowY,
        w: w - 0.3,
        h: rowH,
        fit: "shrink",
        valign: "top",
        paraSpaceAfter: 4,
      },
    );
  });
}

function matchSlide(
  pptx: PptxGenJS,
  m: EvidenceMap["matches"][number],
  index: number,
) {
  const s = pptx.addSlide({ masterName: "ABERDEEN" });
  const n = String(index + 1).padStart(2, "0");

  contentTitle(
    s,
    `Relevant Experience ${n}`,
    m.clientDescriptor ?? "Prior engagement",
    "Why this Aberdeen engagement supports the requirements in this RFP.",
  );

  // "Why relevant" column
  columnHeader(s, 0.6, 2.6, 7.5, "Why this is relevant", BLUE);
  s.addText(m.whyRelevant ?? "", {
    x: 0.6,
    y: 3.2,
    w: 7.5,
    h: 3.2,
    fontFace: FONT,
    fontSize: 13,
    color: ONYX,
    paraSpaceAfter: 6,
    valign: "top",
  });

  // Right column — outcome callout + requirements addressed
  columnHeader(s, 8.3, 2.6, 4.4, "Evidence for review", JADE);

  if (m.outcome) {
    s.addText(m.outcome, {
      x: 8.3,
      y: 3.2,
      w: 4.4,
      h: 2.1,
      fontFace: FONT,
      fontSize: 13,
      color: BLUE,
      bold: true,
      valign: "top",
    });
  }
  const reqs = (m.rfpRequirementsAddressed ?? []).slice(0, 6);
  if (reqs.length) {
    s.addText("REQUIREMENTS ADDRESSED", {
      x: 8.3,
      y: 5.3,
      w: 4.4,
      h: 0.3,
      fontFace: FONT,
      fontSize: 9,
      color: TEAL,
      charSpacing: 5,
      bold: true,
    });
    s.addText(reqs.join("  ·  "), {
      x: 8.3,
      y: 5.6,
      w: 4.4,
      h: 0.8,
      fontFace: FONT,
      fontSize: 11,
      color: ONYX,
      valign: "top",
    });
  }

  bottomBanner(
    s,
    `Match ${n} — ${shorten(m.clientDescriptor ?? "prior engagement", 100)}`,
  );
}

function approachSlide(pptx: PptxGenJS, d: SolutionBlueprint) {
  const streams = d.workstreams ?? [];
  streams.forEach((stream, index) => {
    // Keep the objective with its activities on every continuation slide.
    const activities = stream.keyActivities ?? [];
    const pages = Math.max(1, Math.ceil(activities.length / 4));
    for (let page = 0; page < pages; page++) {
      const slide = pptx.addSlide({ masterName: "ABERDEEN" });
      const label = `WORKSTREAM ${index + 1} OF ${streams.length}`;
      const common = { fontFace: FONT, margin: 0, fit: "shrink" as const, valign: "middle" as const };
      slide.addText(pages === 1 ? label : label + `    /    PART ${page + 1} OF ${pages}`, {
        ...common, x: 0.65, y: 0.35, w: 12, h: 0.28, charSpacing: 3, fontSize: 11, bold: true, color: TEAL,
      });
      slide.addText(stream.name || "How we deliver", {
        ...common, x: 0.65, y: 0.7, w: 12, h: 0.88, fontSize: 24, bold: true, color: BLUE,
      });
      slide.addText(stream.objective ?? "", {
        ...common, x: 0.65, y: 1.72, w: 12, h: 1.12, margin: 9,
        fill: { color: BLUE }, fontSize: 15, color: WHITE,
      });
      const offset = page * 4;
      activities.slice(offset, offset + 4).forEach((activity, i) => {
        const y = 3 + i;
        slide.addText(String(offset + i + 1).padStart(2, "0"), {
          ...common, x: 0.65, y, w: 0.62, h: 0.93, fontSize: 17, color: TEAL, bold: true,
        });
        slide.addText(activity, {
          ...common, x: 1.38, y, w: 11.27, h: 0.93, fontSize: 13, color: ONYX,
        });
      });
    }
  });
}

/**
 * Team slide — named senior roles, responsibilities, and allocation.
 * Per the spine: "Named senior people, roles, and time commitment."
 */
function teamSlide(pptx: PptxGenJS, d: SolutionBlueprint) {
  const people = d.staffingModel ?? [];
  // Reserve the banner area. Long roles and responsibilities wrap independently.
  const capacity = people.some(p => p.responsibility.length > 310 || p.role.length > 60) ? 2 : 3;
  const pages = Math.max(1, Math.ceil(people.length / capacity));
  for (let page = 0; page < pages; page++) {
    const staffing = people.slice(Math.ceil(page * people.length / pages), Math.ceil((page + 1) * people.length / pages));
    const s = pptx.addSlide({ masterName: "ABERDEEN" });
    contentTitle(
      s,
      "Team",
      pages > 1 ? `Proposed team (${page + 1} of ${pages})` : "Proposed team",
      "Proposed staffing and allocations are subject to confirmation.",
    );

    if (!staffing.length) {
      bottomBanner(s, "[NEEDS INPUT] Practice lead to confirm names, roles, credentials and availability.");
      return;
    }
    const rows = staffing.map((p) => [
      { text: p.role, options: { bold: true, color: BLUE } },
      { text: p.responsibility, options: { color: ONYX } },
      { text: `${p.allocationPct}%`, options: { color: TEAL, bold: true } },
    ]);

    s.addTable(
      [
        [
          { text: "Role", options: { bold: true, color: WHITE, fill: { color: BLUE } } },
          { text: "Responsibility", options: { bold: true, color: WHITE, fill: { color: BLUE } } },
          { text: "Allocation", options: { bold: true, color: WHITE, fill: { color: BLUE } } },
        ],
        ...rows,
      ],
      {
        x: 0.6,
        y: 2.35,
        autoPage: false,
        w: 12.1,
        fontFace: FONT,
        fontSize: 12,
        color: ONYX,
        border: { pt: 1, color: "E2E8F0" },
        colW: [3, 7.5, 1.6],
      },
    );

    bottomBanner(
      s,
      "[NEEDS INPUT] Practice lead to confirm names, bios, credentials and availability.",
    );
  }
}

// Balance pages so a ninth milestone does not sit alone on a second slide.
function timelineSlides(pptx: PptxGenJS, timeline: SolutionBlueprint["deliveryTimeline"]) {
  const pages = Math.ceil(timeline.length / 8);
  for (let page = 0; page < pages; page++) {
    const start = Math.ceil(page * timeline.length / pages);
    const end = Math.ceil((page + 1) * timeline.length / pages);
    const slide = pptx.addSlide({ masterName: "ABERDEEN" });
    const title = "Delivery milestones after award" + (page ? " (continued)" : "");
    contentTitle(slide, "Timeline", title);
    timelineRows(slide, timeline.slice(start, end));
    bottomBanner(slide, pages === 1
      ? "Proposed delivery schedule"
      : `Milestones ${start + 1}–${end} of ${timeline.length}     |     Page ${page + 1} of ${pages}`);
  }
}

function timelineRows(s: PptxGenJS.Slide, items: SolutionBlueprint["deliveryTimeline"]) {
  // Reserve space between the title rule at 1.55 and the banner at 6.55 inches.
  const rowH = Math.min(0.8, 4.4 / items.length);
  const y0 = 2.0 + (4.4 - rowH * items.length) / 2;
  items.forEach((m, i) => {
    const y = y0 + i * rowH;
    // Week pill
    s.addShape("roundRect", {
      x: 0.6,
      y,
      w: 1.4,
      h: 0.4,
      fill: { color: TEAL, transparency: 80 },
      line: { color: TEAL, width: 0.75 },
      rectRadius: 0.05,
    });
    s.addText(m.weekOffset, {
      x: 0.6,
      y,
      w: 1.4,
      h: 0.4,
      fontFace: FONT,
      fontSize: 11,
      color: TEAL,
      bold: true,
      align: "center",
      valign: "middle",
    });
    // Milestone label
    s.addText(m.milestone, {
      x: 2.15,
      y,
      w: 10.5,
      h: 0.4,
      fontFace: FONT,
      fontSize: 12,
      color: ONYX,
      valign: "middle",
    });
  });
}

/**
 * Commercials placeholder — explicit [NEEDS INPUT] rather than made-up numbers.
 * Per the spine: pricing must come from the corpus or be [NEEDS INPUT].
 */
function commercialsSlide(pptx: PptxGenJS) {
  const s = pptx.addSlide({ masterName: "ABERDEEN" });
  contentTitle(
    s,
    "Commercials",
    "Transparent, by deliverable",
    "Aberdeen will not commit to a price without evidenced rates and an agreed scope.",
  );

  // NEEDS INPUT callout box
  s.addShape("roundRect", {
    x: 0.6,
    y: 2.8,
    w: 12.1,
    h: 2.5,
    fill: { color: "FEF3C7" },
    line: { color: "F59E0B", width: 1 },
    rectRadius: 0.1,
  });
  s.addText("[NEEDS INPUT]", {
    x: 0.9,
    y: 3.0,
    w: 6,
    h: 0.5,
    fontFace: FONT,
    fontSize: 14,
    bold: true,
    color: "92400E",
  });
  s.addText(
    "Cost proposal by deliverable — fixed-fee or T&M, pulled from the rate card, or a range with the caveats spelled out.",
    {
      x: 0.9,
      y: 3.55,
      w: 11.5,
      h: 1.0,
      fontFace: FONT,
      fontSize: 13,
      color: ONYX,
      valign: "top",
    },
  );
  s.addText("Resolves with: commercial lead", {
    x: 0.9,
    y: 4.7,
    w: 11.5,
    h: 0.4,
    fontFace: FONT,
    fontSize: 11,
    color: BLUE,
    italic: true,
  });

  bottomBanner(
    s,
    "Benefits numbers require an agreed baseline before commitment — called out in assumptions.",
  );
}

function humanElementSlide(pptx: PptxGenJS, whyAberdeen: string | undefined) {
  const s = pptx.addSlide();
  s.background = { color: BLUE };

  // Faded teal accent
  s.addShape("triangle", {
    x: 10.5,
    y: 4.5,
    w: 3,
    h: 3,
    fill: { color: TEAL, transparency: 70 },
    line: { color: TEAL, width: 0 },
  });

  s.addText("THE HUMAN ELEMENT", {
    x: 0.7,
    y: 1.2,
    w: 12,
    h: 0.4,
    fontFace: FONT,
    fontSize: 12,
    color: TEAL,
    bold: true,
    charSpacing: 8,
  });

  const pull = (whyAberdeen ?? "").split(/(?<=[.!?])\s+/).slice(0, 2).join(" ");
  s.addText(pull || "Low ego. High ownership. Accountable through delivery.", {
    x: 0.7,
    y: 1.9,
    w: 11.5,
    h: 4.5,
    fontFace: FONT,
    fontSize: 32,
    color: WHITE,
    paraSpaceAfter: 12,
    valign: "top",
  });

  s.addText(`— ${brand.companyName}`, {
    x: 0.7,
    y: 6.4,
    w: 6,
    h: 0.4,
    fontFace: FONT,
    fontSize: 12,
    color: TEAL,
    italic: true,
  });
}

function closer(pptx: PptxGenJS) {
  const s = pptx.addSlide();
  s.background = { color: BLUE };

  // Teal radial glow bottom-left (simulated with two triangles)
  s.addShape("triangle", {
    x: -1,
    y: 4,
    w: 5,
    h: 4,
    fill: { color: TEAL, transparency: 75 },
    line: { color: TEAL, width: 0 },
  });

  s.addText("Low ego.  High ownership.", {
    x: 0.7,
    y: 2.7,
    w: 12,
    h: 1.0,
    fontFace: FONT,
    fontSize: 44,
    color: WHITE,
  });
  s.addText("Let's build the response.", {
    x: 0.7,
    y: 3.9,
    w: 12,
    h: 0.7,
    fontFace: FONT,
    fontSize: 22,
    color: TEAL,
  });
}
