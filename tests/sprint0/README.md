# Sprint 0 regression tests

Run from the repository root using installed dependencies. On the Preview checkout with Node 26.5, enable Math.sumPrecise for PDF parsing.

```powershell
node --js-sum-precise --import tsx --test tests/sprint0/exports.test.ts
```

For a second run after tsx has cached the transforms, the following PowerShell command denies Node network access, child processes and workers. A cache miss may require a fresh compile with the first command.

```powershell
node --js-sum-precise --permission --allow-fs-read=* --allow-fs-write="$env:TEMP" --import tsx --test --test-isolation=none --test-reporter=spec tests/sprint0/exports.test.ts
```

The tests use hand-authored engine results, the three fictional PDFs in reference/mock-rfps, the local proposal spine and in-memory Office files. Never copy the historical Preview exports, Armory records or the private baseline manifest into the suite. No external index, authentication, model or storage service is required.

## Batch A at 15fee2e

Expect a nonzero exit. There are 8 passing checks and 22 failing assertions. Keep failures visible while correcting one behavior at a time. Investigate any change in the passing controls and any failure to load a fixture or to build a file.

| Ticket | Failing assertions | Observed behavior |
| --- | ---: | --- |
| S0-03 | 6 | Empty Word response asserts completeness, three decks claim roster confirmation, both Sonora files repeat a planted layoff guarantee |
| S0-04 | 4 | Both formats repeat an invented achieved target and an unsupported firm-wide no-experience claim |
| S0-05 | 3 | Reordered D3 becomes D1 in each synthetic Word table |
| S0-06 | 3 | Each deck loses milestones nine and ten |
| S0-07 | 4 | Ampersand heading and three PDF terms fields fail while the spelled-out heading passes |
| S0-08 | 2 | Sonora and Wayfarer request three references instead of two |

The reordered rows and overflow schedules are deliberate stress cases. The planted claims test what reaches the files, not model behavior. Check actual slide and page layout separately. The suite does not cover authorization, live retrieval, sign-in, business comparisons or approval to release. Keep the original baseline immutable and record reviewed changes separately.

## Batch B on the Sprint 0 feature branch

At the end of S0-03 and S0-04, 27 of 39 checks pass. The 12 open failures are the original S0-05 through S0-08 cases above. Run the 19 Batch B checks alone with the following command.

```powershell
node --js-sum-precise --import tsx --test --test-name-pattern="S0-03|S0-04" tests/sprint0/exports.test.ts
```

The export rules flag selected English claim patterns in a copy of the draft. They cannot establish source truth, prove approval, or detect arbitrary paraphrases. A flagged sentence may contain other information. Compare it with the saved draft during human review. An empty matches array records the limits of the search. Missing results do not establish that a search ran. The prompt change requires separate authorized model evaluation.

## Batch C on the Sprint 0 feature branch

The suite has 63 tests. Only the three S0-06 deck timeline tests remain red.
To exercise the 34 Batch C checks in isolation use the following command.

```powershell
node --js-sum-precise --import tsx --test --test-name-pattern="S0-0[5789]" tests/sprint0/exports.test.ts
```

The source PDF tests use fictional section 8 clauses. The export tests supply
structured briefs directly, including reordered rows and a legacy row without
a source label. They cannot prove live model extraction. Missing D numbers are
flagged against explicit lists in the brief. Preserve the original RFP for
manual reconciliation, especially where a legacy brief lacks a list. Review
English constraint flags against the complete clause, including exceptions.
Text extraction cannot validate slide layout or readability.

## Batch D on the Sprint 0 feature branch

All 71 checks pass, including 11 S0-06 checks. Use the command below for just the timeline cases.

```powershell
node --js-sum-precise --import tsx --test --test-name-pattern=S0-06 tests/sprint0/exports.test.ts
```

The exporter preserves input order, including repeated dates, and balances up to eight milestones per page. The tests cover 0, 8, 9, 10, 16 and 17 milestones. When changing layout, inspect PowerPoint renders of both pages for each ten-row case and an eight-row page with a two-line final label. Check the footer clearance and date alignment separately from text extraction.

## S0-10 editor recheck

Run `node --test tests/sprint0/editor.test.mjs` with Playwright available to
Node (locally or via NODE_PATH), installed Edge or EDITOR_BROWSER=chrome,
and the existing esbuild tool from the development dependency tree. This
offline browser harness uses React and EditingProvider with synthetic values.
It checks the first DOM commit after a parent update, typing and blur callbacks.
It does not call a save API or simulate multi-user conflict resolution.
