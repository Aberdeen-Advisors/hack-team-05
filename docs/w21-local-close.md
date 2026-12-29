# Pursuit Accelerator | W2.1 local completion

**Decision** — Close the local W2.1 development scope. Keep client-facing acceptance on hold. W1.4, live retrieval and hosted W1.3 remain deferred. The next Wave 2 exercise can use isolated synthetic evidence for W2.2.

## Review the offline example

Open W21-Proposal-Trace.html, open the register and compare the saved proposal. For R1 compare the executive summary with the proposed approach. The first discusses a report and the second commits to its delivery within five business days. Select the latter, give a rationale and confirm it. For R2 inspect the scoring overstatement. Choose Record a gap, explain the change needed and save. R3 needs a separate pricing response. The demonstration uses invented text and in-memory decisions. Refresh resets it.

## Local acceptance evidence

| Test | Observed outcome |
|---|---|
| Cascadia, Sonora and Wayfarer PDFs | Five pages each, with 30, 30 and 31 candidate passages respectively. Each suggested quotation exists on its cited page. No original file changed. |
| Wayfarer line wrapping | Corrected the scanner after it separated a consequence from the condition. The test requires the full crew-wage condition and lower score on page 5, plus the separate generic-playbook rejection. |
| Word table and multi-location support | A generated Word table preserved a split obligation across extracted cells. Contiguous citations validate both ends, retain exact text and include the location range in the reviewed input. |
| Contract review | Checks flag missing deliverable owners, unconfirmed mandatory status, mismatched timing, activity-only language, reversed restrictions, weakened commitments, unsupported price strings and added rejection penalties. |
| Trace review | The owner chooses a suggested or manually selected paragraph, records a rationale and confirms the response or marks a gap. Checks run again on the server. Decisions persist separately from intake and generated text. |
| Access and version safety | Other users were denied read and write access. A second stale submission returned a conflict. A new run invalidated access to the old review. Changed snapshot IDs do not inherit previous decisions. |

The application uses the existing disposable standalone guard and local PostgreSQL harness. The trace endpoint requires the current approved intake, a matching completed local job and the current saved proposal. Reviews are append-only and scoped to the register version and saved workspace snapshot. The current UI shows one active passage or gap per requirement across executive summary, understanding, approach and Why Aberdeen. It does not add internal tags to client text. Reviewers should refresh after proposal edits.

**109 automated checks passed** across 55 unit and regression checks, 47 PostgreSQL and integration checks and 7 browser checks. The standalone demo also passed its separate offline walkthrough. TypeScript, lint, local Next.js build and whitespace checks passed. Existing dynamic file tracing in the export module still produces a build warning. The PDF parser logged font substitution and Math.sumPrecise warnings. Text extraction and citation assertions passed, but page layout, table structure and completeness are not guaranteed.

## Scope and remaining risks

The reviewer remains responsible for meaning, exceptions, dates, price authority and actual fulfillment. English wording rules and shared terms can produce false positives or miss paraphrases. The 91 suggestions are not a verified requirement count. The tests use synthetic inputs and controlled drafts. No live model, OCR, rendered client file verification, enterprise permission test or hosted release was performed. The application records traceability separately from export approval.

Both Wayfarer findings are open release blockers.

1. Verify section 8 and R24 in named and masked Word page 2 and PowerPoint slide 3. Preserve the lower score for insufficient brand-risk justification and section 1's distinct rejection of a generic playbook. The intake regression and proposed-text guard do not repair the saved exports.
2. Reproduce the original long fourth risk on slide 3. Verify visually that the full no-guarantee-of-award line clears the banner in both decks. Check the paired Word renders before acceptance.

No hosted changes, configuration changes, push, deployment or paid requests. Incremental cost was $0. The cumulative patch includes the earlier local W1.3 and W2.1 work at base b84e97b. It is a backup of the existing working tree. Do not apply it over that same tree.
