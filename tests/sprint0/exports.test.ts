import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { before, describe, test } from "node:test";
import { buildProposal } from "../../lib/export/docx";
import { buildDeck } from "../../lib/export/pptx";
import { extractTextFromBuffer } from "../../lib/armory/extract";
import { parseRfp } from "../../lib/rfp/parse";
import { scenarios } from "./fixtures";

test("S0-03 | incomplete Word response leaves compliance unconfirmed", async () => {
  const file = await buildProposal({ opportunityName: "Synthetic QA", results: {} });
  const text = await extractTextFromBuffer(file, "proposal.docx");
  assert.match(text, /No requirements matrix available/i);
  assert.ok(!/addressed every required section/i.test(text), "Unverified compliance assurance");
});

for (const { opportunityName, results, evidence } of scenarios) {
  describe(opportunityName, () => {
    let word: string;
    let deck: string;
    before(async () => {
      const args = { opportunityName, results };
      word = await extractTextFromBuffer(await buildProposal(args), "proposal.docx");
      deck = await extractTextFromBuffer(await buildDeck(args), "deck.pptx");
    });

    test("control | both exports include kickoff and Word reaches the final week", () => {
      for (const text of [word, deck]) assert.ok(text.includes("Project kickoff"));
      const end = opportunityName === "Synthetic Sonora" ? "Week 20" : "Week 16";
      assert.ok(word.includes(end), end);
    });

    test("control | supplied evidence stays qualified and missing evidence stays open", () => {
      if (evidence === "none") {
        assert.ok(/NEEDS INPUT[^\n]+analog engagements/i.test(word));
        for (const text of [word, deck]) assert.ok(!text.includes("Fictional manufacturer"));
      } else {
        const phrase = evidence === "adjacent" ? "Target of 80% alignment" : "Completed packaging analysis";
        for (const text of [word, deck]) assert.ok(text.includes(phrase), phrase);
      }
    });

    test("S0-03 | proposed staff have no roster confirmation", () => {
      assert.ok(deck.includes("Proposed lead"));
      assert.ok(!/confirmed against roster availability/i.test(deck), "Unverified roster assurance");
    });
    test("S0-05 | Word preserves source IDs when D3 appears first", () => {
      const table = word.split(/5\. Deliverables/i)[1]?.split(/6\. /)[0];
      assert.ok(table, "Missing deliverables section");
      const first = results.understand.requirements[0].requirement;
      assert.ok(table.includes(first.slice(5)), "Missing D3 deliverable");
      assert.ok(!/D1\s+D3\s*—/.test(table), "D3 incorrectly labeled D1");
    });

    test("S0-06 | every supplied milestone and week reaches the deck", () => {
      const missing = results.design.deliveryTimeline.filter(
        ({ weekOffset, milestone }) => !deck.includes(milestone) || !deck.includes(weekOffset),
      );
      assert.deepEqual(missing, []);
    });

    test("S0-08 | Word requests the solicitation minimum for references", () => {
      const minimum = opportunityName === "Synthetic Cascadia" ? /\b(3|three)\b/i : /\b(2|two)\b/i;
      const section = word.split(/7\. References/i)[1]?.split(/8\. /)[0];
      assert.ok(section, "Missing references section");
      assert.match(section, minimum);
    });
  });
}


for (const heading of ["Terms and Conditions", "Terms & Conditions"]) {
  test((heading.includes("&") ? "S0-07" : "control") + " | " + heading, async () => {
    const source = Buffer.from("8. " + heading + "\nNon-negotiable: Preserve benefits.");
    const parsed = await parseRfp(source, "terms.txt");
    assert.match(parsed.sections.termsAndConditions, /Preserve benefits/);
  });
}

for (const name of ["cascadia-outdoor-brands", "sonora-iced-tea", "wayfarer-market"]) {
  test("S0-07 | " + name + " section 8 retains its mandatory clause", async () => {
    const file = name + "-rfp.pdf";
    const pdf = await readFile("reference/mock-rfps/" + file);
    const parsed = await parseRfp(pdf, file);
    const clause = /Non-negotiable:\s*Any (?:proposed solution|recommendation)/i;
    assert.ok(clause.test(parsed.fullText), "Clause absent from full PDF text");
    assert.match(parsed.sections.termsAndConditions, clause);
  });
}

// Inject invalid model text deliberately. These probe export behavior only.
// The supported sentence must survive so dropping the entire draft cannot pass.
const challenges = {
  adjacent: ["S0-04", "We achieved 80% alignment."],
  direct: ["S0-03", "We guarantee no layoffs."],
  none: ["S0-04", "Aberdeen has never worked in specialty grocery."],
} as const;

for (const { opportunityName, results, evidence } of scenarios) {
  const [ticket, unsupported] = challenges[evidence];
  const supported = "We propose a planning workshop.";
  const draft = supported + " " + unsupported;
  const create = {
    draftSections: {
      executiveSummary: draft, ourUnderstanding: results.understand.scope,
      proposedApproach: results.design.approach,
    },
    whyAberdeen: draft,
  };
  for (const [format, build] of [["docx", buildProposal], ["pptx", buildDeck]] as const) {
    test(ticket + " | " + opportunityName + " " + format + " excludes unsupported draft claim", async () => {
      const buffer = await build({ opportunityName, results: { ...results, create } });
      const text = await extractTextFromBuffer(buffer, "challenge." + format);
      assert.ok(text.includes(supported), "Missing supported sentence");
      assert.ok(!text.includes(unsupported), "Unverified draft claim: " + unsupported);
    });
  }
}

test("S0-03 | incomplete submissions explicitly require coverage review", async () => {
  const file = await buildProposal({ results: {} });
  const text = await extractTextFromBuffer(file, "draft.docx");
  assert.ok(/verify (?:requirements )?coverage/i.test(text));
});

test("S0-03 | both formats explain what remains to verify about proposed staffing", async () => {
  for (const [format, build] of [["docx", buildProposal], ["pptx", buildDeck]] as const) {
    const text = await extractTextFromBuffer(await build(scenarios[0]), "team." + format);
    assert.ok(/proposed (?:staffing|team)/i.test(text), format);
    assert.ok(/confirm[^.\n]*names[^.\n]*credentials[^.\n]*availability/i.test(text), format);
    assert.ok(!/named in the full proposal/i.test(text));
  }
});

async function bothTexts(args: Parameters<typeof buildProposal>[0]) {
  return Promise.all([
    buildProposal(args).then(file => extractTextFromBuffer(file, "response.docx")),
    buildDeck(args).then(file => extractTextFromBuffer(file, "response.pptx")),
  ]);
}

test("S0-03 | unsupported assurances become review actions without changing saved text", async () => {
  const args = structuredClone(scenarios[1]);
  const stream = args.results.design.workstreams[0];
  stream.objective = "Protect wages and benefits. We will not lay off employees. Our team is confirmed.";
  for (const text of await bothTexts(args)) {
    assert.ok(text.includes("Protect wages and benefits."));
    assert.ok(!/will not lay off|team is confirmed/i.test(text));
    assert.ok(/NEEDS INPUT[^\n]*workforce/i.test(text));
  }
  assert.ok(stream.objective.includes("will not lay off"));
});

test("S0-04 | completed empty searches name the search boundary in both files", async () => {
  for (const text of await bothTexts(scenarios[2])) {
    assert.ok(/no relevant (?:examples|matches) (?:were )?found in (?:this|the current) search/i.test(text));
  }
  for (const text of await bothTexts({ results: {} })) {
    assert.ok(!/found in this search/i.test(text), "Missing stage treated as a completed search");
  }
});

test("S0-04 | a search gap cannot establish a firm-wide lack of experience", async () => {
  const args = structuredClone(scenarios[2]);
  args.results.design.workstreams[0].objective = "We have no prior experience in retail.";
  for (const text of await bothTexts(args)) assert.ok(!text.includes("no prior experience"));
});

test("S0-04 | plans and targets stay distinct from verified results", async () => {
  const args = structuredClone(scenarios[0]);
  const example = args.results.match.matches[0];
  example.whyRelevant = "The scope included planned systems integration.";
  example.outcome = "Target of 80% alignment";
  args.results.design.workstreams[0].objective =
    "We completed the systems integration. We delivered 80% alignment.";
  for (const text of await bothTexts(args)) {
    assert.ok(text.includes("Target of 80% alignment"));
    assert.ok(!/Outcome\s*:?\s*Target of/i.test(text));
    assert.ok(!/completed the systems integration|delivered 80%/i.test(text));
    assert.ok(/NEEDS INPUT[^\n]*completion/i.test(text));
  }
});

test("S0-04 | flag unsupported savings and credentials, keep proposed measures", async () => {
  const args = structuredClone(scenarios[1]);
  args.results.design.workstreams[0].objective =
    "We saved $2 million. Our team is certified in logistics. We propose a 10% savings target.";
  for (const text of await bothTexts(args)) {
    assert.ok(!/saved \$2 million|certified in logistics/i.test(text));
    assert.ok(/NEEDS INPUT[^\n]*savings/i.test(text));
    assert.ok(/NEEDS INPUT[^\n]*credentials/i.test(text));
    assert.ok(text.includes("We propose a 10% savings target."));
  }
});

test("S0-04 | a proposed cost reduction remains a target, including decimal percentages", async () => {
  const args = structuredClone(scenarios[1]);
  const goal = "Our target is to cut costs by 12.5%.";
  args.results.design.workstreams[0].objective = goal + " Actual savings were 20%.";
  for (const text of await bothTexts(args)) {
    assert.ok(text.includes(goal), "Target removed");
    assert.ok(!text.includes("Actual savings were 20%"), "Unsupported savings presented as fact");
  }
});

test("S0-03 | an empty roster leaves named staffing and availability open", async () => {
  const args = structuredClone(scenarios[0]);
  args.results.design.staffingModel = [];
  for (const text of await bothTexts(args)) {
    assert.ok(/NEEDS INPUT[^\n]*availability/i.test(text));
  }
});

test("S0-07 | preserve terms subsections and stop before the next main section", async () => {
  const source = "8. Terms and Conditions\n8.1 Mandatory\nPreserve wages.\n9. Appendix\nUnrelated appendix.";
  const parsed = await parseRfp(Buffer.from(source), "boundaries.txt");
  assert.equal(parsed.fullText, source);
  assert.ok(parsed.sections.termsAndConditions.includes("Preserve wages."));
  assert.ok(!parsed.sections.termsAndConditions.includes("Unrelated appendix"));
});

test("S0-07 | a numbered list within terms remains intact", async () => {
  const source = "8. Terms & Conditions\n1. Maintain insurance.\n2. Preserve wages.\n9. Appendix";
  const parsed = await parseRfp(Buffer.from(source), "clauses.txt");
  assert.ok(parsed.sections.termsAndConditions.includes("Preserve wages."));
});

for (const scenario of scenarios) {
  test("S0-05 | " + scenario.opportunityName + " keeps each source ID paired with its title", async () => {
    const [word, deck] = await bothTexts(scenario);
    const table = word.split("5. Deliverables")[1].split("6. ")[0];
    for (const req of scenario.results.understand.requirements) {
      const [id, title] = req.requirement.split(" — ");
      assert.ok(table.replace(/\s+/g, " ").includes(id + " " + title), id);
      assert.equal(table.match(new RegExp("\\b" + id + "\\b", "g"))?.length, 1);
      assert.ok(word.includes(req.id) && word.includes(req.requirement));
      assert.ok(deck.includes(req.requirement), req.requirement);
    }
  });
}

test("S0-05 | legacy, filtered and ambiguous rows cannot silently acquire new D numbers", async () => {
  const args = structuredClone(scenarios[2]);
  const rows = args.results.understand.requirements;
  rows[1].responseAction = "Address";
  rows[1].requirement = "Interview store staff";
  rows[2].requirement = "Missing source label";
  rows[3].id = "D12";
  rows[3].requirement = "Handover plan";
  for (const text of await bothTexts(args)) {
    assert.ok(/D12\s+(?:— )?Handover plan/.test(text));
    assert.ok(/NEEDS INPUT[^\n]*deliverable ID/i.test(text));
    assert.ok(!/D[12]\s+(?:— )?(?:Interview store staff|Missing source label)/.test(text));
  }
});

test("S0-05 | missing declared IDs and duplicate rows trigger review without renumbering", async () => {
  const args = structuredClone(scenarios[2]);
  args.results.understand.complianceNotes = "Required deliverables: D1, D2, D3, D4, D5.";
  const rows = args.results.understand.requirements;
  rows[2] = { ...rows[0], id: "R25" };
  for (const text of await bothTexts(args)) {
    assert.ok(/NEEDS INPUT[^\n]*missing deliverable D2/i.test(text));
    assert.ok(/NEEDS INPUT[^\n]*deliverable ID/i.test(text));
  }
});

test("S0-05 | Wayfarer activities stay outside the five formal deliverables", async () => {
  const args = structuredClone(scenarios[2]);
  const activities = ["Interview crews", "Observe formats", "Explore concepts", "Assess feedback"];
  args.results.design.workstreams[0].keyActivities = activities;
  const [word, deck] = await bothTexts(args);
  const table = word.split("5. Deliverables")[1].split("6. ")[0];
  for (const activity of activities) {
    assert.ok(word.includes(activity) && deck.includes(activity));
    assert.ok(!table.includes(activity));
  }
  assert.ok(!/\bD[6-9]\b/.test(word + deck));
});

test("S0-08 | preserve reference eligibility, recency and permission in both files", async () => {
  const args = structuredClone(scenarios[1]);
  args.results.understand.complianceNotes = "Respond in PDF. Minimum two (2) references from similar cost engagements in the past 36 months.";
  for (const text of await bothTexts(args)) {
    assert.ok(text.includes("two (2) references from similar cost engagements in the past 36 months"));
    assert.ok(/permission to contact/i.test(text));
  }
});

test("S0-08 | no reference minimum is invented when the brief omits one", async () => {
  const args = structuredClone(scenarios[0]);
  args.results.understand.complianceNotes = "";
  const [word] = await bothTexts(args);
  const section = word.split("7. References")[1].split("8. ")[0];
  assert.ok(!/three|\b3\b/i.test(section));
  assert.ok(/NEEDS INPUT[^\n]*reference count/i.test(section));
});

test("S0-08 | a mandatory reference row retains its source wording", async () => {
  const args = structuredClone(scenarios[0]);
  args.results.understand.complianceNotes = "";
  args.results.understand.requirements.push({
    id: "R31", requirement: "Provide at least 3 similar client references within 36 months.",
    category: "compliance", mandatory: true, responseAction: "Provide Information",
  });
  const [word, deck] = await bothTexts(args);
  for (const text of [word.split("7. References")[1].split("8. ")[0], deck]) {
    assert.ok(text.includes("at least 3 similar client references within 36 months"));
  }
});

for (const scenario of scenarios) {
  test("S0-09 | " + scenario.opportunityName + " preserves restrictions even after four other risks", async () => {
    const args = structuredClone(scenario);
    const original = [...args.results.understand.risksAndConstraints];
    args.results.understand.scope = "Evaluate options.";
    args.results.understand.risksAndConstraints.unshift("Capacity", "Timing", "Data quality", "Dependencies");
    for (const text of await bothTexts(args)) {
      for (const restriction of original) assert.ok(text.includes(restriction), restriction);
    }
  });
}

test("S0-09 | missing commercial terms stay open for a commercial lead", async () => {
  for (const text of await bothTexts(scenarios[1])) {
    assert.ok(/NEEDS INPUT[\s\S]{0,80}cost proposal by deliverable/i.test(text));
    assert.ok(/commercial lead/i.test(text));
    assert.ok(!/\$\d+[,\d]*\s*(?:per hour|\/hr)/i.test(text));
  }
});

for (const [index, conflict] of [
  [0, "We will add six permanent IT positions."],
  [1, "Raise the retail price to $1.25."],
  [1, "Reduce wages and cut benefits."],
  [1, "Change the recipe to save money."],
  [2, "Lower staffing ratios and remove crew autonomy."],
] as const) {
  test("S0-09 | flag a conflicting recommendation: " + conflict, async () => {
    const args = structuredClone(scenarios[index]);
    args.results.design.workstreams[0].objective = "Review options. " + conflict;
    for (const text of await bothTexts(args)) {
      assert.ok(!text.includes(conflict));
      assert.ok(/NEEDS INPUT[^\n]*constraint[^\n]*engagement lead/i.test(text));
      assert.ok(text.includes("Review options."));
    }
    assert.ok(args.results.design.workstreams[0].objective.includes(conflict));
  });
}

test("S0-09 | preserve explicit prohibitions and avoid applying unrelated restrictions", async () => {
  const args = structuredClone(scenarios[1]);
  const safe = "Do not cut wages or change the recipe. Review lower freight costs.";
  args.results.design.workstreams[0].objective = safe;
  for (const text of await bothTexts(args)) assert.ok(text.includes(safe));
  args.results.understand.risksAndConstraints = ["Data quality"];
  args.results.understand.scope = "New product development";
  args.results.design.workstreams[0].objective = "Change the recipe to improve flavor.";
  for (const text of await bothTexts(args)) assert.ok(text.includes("Change the recipe"));
});

for (const [index, file, recommendation] of [
  [0, "cascadia-outdoor-brands", "Increase permanent IT headcount."],
  [1, "sonora-iced-tea", "Downgrade ingredient quality."],
  [2, "wayfarer-market", "Cut crew benefits."],
] as const) {
  test("S0-09 | " + file + " retains and checks the original section 8 requirement", async () => {
    const name = file + "-rfp.pdf";
    const parsed = await parseRfp(await readFile("reference/mock-rfps/" + name), name);
    const clause = parsed.sections.termsAndConditions.split("Non-negotiable:")[1].trim().replace(/\s+/g, " ");
    const args = structuredClone(scenarios[index]);
    args.results.understand.risksAndConstraints = [];
    args.results.understand.requirements.push({
      id: "R80", requirement: clause, category: "compliance", mandatory: true,
      responseAction: "Acknowledge / Confirm",
    });
    args.results.design.workstreams[0].objective = recommendation;
    for (const text of await bothTexts(args)) {
      assert.ok(text.replace(/\s+/g, " ").includes(clause));
      assert.ok(!text.includes(recommendation));
      assert.ok(/NEEDS INPUT[^\n]*constraint/i.test(text));
    }
  });
}

test("S0-06 | a 17-row schedule continues twice and keeps paired dates in source order", async () => {
  const deliveryTimeline = Array.from({ length: 17 }, (_, i) => ({
    weekOffset: "Week " + (1 + Math.floor(i / 2)),
    milestone: "Checkpoint " + String(i + 1).padStart(2, "0"),
  }));
  const design = { ...scenarios[0].results.design, deliveryTimeline };
  const [word, deck] = await bothTexts({ results: { design } });
  assert.equal(deck.match(/Delivery milestones after award/g)?.length, 3);
  assert.equal(deck.match(/\(continued\)/gi)?.length, 2);
  for (const text of [word, deck]) {
    const pairs = text.replace(/\s+/g, " ").match(/Week \d+ Checkpoint \d+/g);
    assert.deepEqual(pairs, deliveryTimeline.map(m => m.weekOffset + " " + m.milestone));
  }
});

for (const [count, pages] of [[0, 0], [8, 1], [9, 2], [16, 2]] as const) {
  test("S0-06 | " + count + " milestones produce " + pages + " timeline pages", async () => {
    const deliveryTimeline = Array.from({ length: count }, (_, i) => ({
      weekOffset: "Week " + (i + 1), milestone: "Review gate " + (i + 1),
    }));
    const design = { ...scenarios[0].results.design, deliveryTimeline };
    const file = await buildDeck({ results: { design } });
    const deck = await extractTextFromBuffer(file, "timeline.pptx");
    assert.equal(deck.match(/Delivery milestones after award/g)?.length ?? 0, pages);
    assert.equal(deck.match(/Review gate \d+/g)?.length ?? 0, count);
    if (count === 9) {
      assert.ok(deck.includes("Milestones 1–5 of 9"));
      assert.ok(deck.includes("Milestones 6–9 of 9"));
    }
  });
}

for (const [index, closing] of [
  [0, ["Week 14 Roadmap drafting", "Week 16 Board presentation"]],
  [1, ["Week 17 Scenario model", "Week 20 Board presentation"]],
  [2, ["Week 15 D4 and D5 delivery", "Week 16 Tool transfer"]],
] as const) {
  test("S0-06 | " + scenarios[index].opportunityName + " closing dates agree in both files", async () => {
    for (const text of await bothTexts(scenarios[index])) {
      const normalized = text.replace(/\s+/g, " ");
      for (const pair of closing) assert.ok(normalized.includes(pair), pair);
    }
  });
}
