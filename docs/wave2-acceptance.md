# Wave 2 | Local integrated acceptance

**Pass for the synthetic workflow. Both Wayfarer defects passed local regression checks.** Client release and hosted readiness remain separate decisions.

## Alder Lane retail controls

The local scenario covers a single mandatory report for 12 stores within five business days. The integration test uses a disposable PostgreSQL cluster, synthetic identities, the local API handlers, the worker queue and five deterministic stage responses. It checks the workflow and export content. It does not measure model quality or elapsed time for a human user. Separate browser tests cover qualification, revision conflicts, reviewer access, intake and addenda.

| Step | Observed result |
|---|---|
| Qualify | The guide first requested qualification, then displayed the overdue delivery condition. |
| Add the RFP | The register detected the mandatory clause. Marking it covered without a reference was refused. An open gap could be recorded. |
| Review evidence | The synthetic library returned a direct match. Adding its reference required review, register approval, reconfirmation of qualification and selection on the current register. Earlier inputs could not authorize a start. |
| Approve strategy | A conditional bid reached strategy review. The owner could continue only after recording a current Bid. |
| Review the proposal | The proposal stayed in review until the owner linked the requirement to a passage covering the output, scale and timing. |
| Export | The stored draft produced Word and PowerPoint packages with the 12-store and five-business-day commitment. Neither included the synthetic example name or identifier. |
| Withdraw support | Withdrawal changed internal readiness back to Review gaps and put Evidence first. |

**Recommended next step.** Let the owner bring a selected evidence reference into the requirement row directly. Separate changes to internal coverage from changes to buyer terms so reviewers can see which decisions need to be revisited. Preserve current approval checks until that distinction is tested. The present process creates repeat work even for one row. A direct synthetic match establishes rehearsal coverage only.

## Wayfarer verification

The original archive contains the exported files and aggregate stage metrics. The complete saved model payload was unavailable locally. The review copies reuse both archived buyer modes. The current Word exporter supplied the revised risk paragraph and the PowerPoint exporter regenerated slide 3 from the saved bullet lists and R24. Only the affected Word document part and slide 3 changed within the packages. A repeat run reproduced all six affected parts including the two layout stress cases.

- **Scoring.** Section 8 / R24 calls for brand-risk justification or a lower score on Understanding of Brand & Crew Culture (30%). Section 1 separately rejects a generic retail playbook. The generation instruction and a narrow reconciliation check address this pattern in completed briefs and export copies. The check requires a single matching scored row. It leaves unrelated, conflicting and ambiguous rows unchanged. It cannot replace human review of other language.
- **Layout.** The slide adapts typography to text length and carries additional risks to the requirements slides. Word and PowerPoint rendered both modes locally. Visual inspection of page 2 and slide 3 confirmed the distinction. In both corrected decks and both original-length stress renders the fourth risk remains visible above the banner, including the full no-guarantee-of-award statement. Stress screenshots retain the original incorrect scoring text for layout comparison only.
- **Masking.** Both Word files retained 11 pages and both decks retained 30 slides. Named outputs retained the buyer. The masked package text and rendered documents omitted the buyer and supplied contact aliases. These remain internal drafts with unresolved input markers and unverified credentials.

No live generation, hosted data access, configuration change, push or deployment. No additional spend. The original baseline and saved exports remain in place.
