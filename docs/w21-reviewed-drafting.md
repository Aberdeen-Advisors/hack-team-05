# Pursuit Accelerator | W2.1 reviewed drafting

This local checkpoint supersedes the initial intake prototype. W1.4 and hosted W1.3 remain deferred. No change to hosted systems, configuration, dependencies, saved source fixtures or original Armory. No live inference, push or deployment. Incremental cost was $0.

## Try the offline example

Open W21-Reviewed-Drafting.html and select Open register. The scanner has found a new buyer amendment. Select Review passage, apply it to R2, enter a reason and save. Recheck R2 and dependent R4 with a reason for each. The separate pricing requirement retains its identity. Confirm the three original files and approve for local drafting. Expand Strategy input and Proposal input to see the data each stage receives. Refresh to reset. The standalone sample keeps decisions in memory. It uses synthetic documents and no external services.

## What the owner controls

- English numbering, obligation, action and scoring patterns propose exact passages. Suggestions are editable and can update an existing stable ID. The owner can exclude a passage with a reason and later restore it.
- Unresolved suggestions, missing primary documents, outstanding dependency reviews, unsupported rejection labels and missing file confirmations block approval. Missing assignments, mandatory decisions, destinations and support remain visible follow-ups for internal drafts. The checks cannot establish semantic completeness.
- Versioned owner decisions are replayed from the existing disposable intake change log. Every subsequent change reopens review. The local queue pins the approved version, rejects unapproved registers, and checks changes before accepting output. A pursuit with no register retains its earlier fixture path.
- Strategy receives the current clauses, consequences, dependencies and scoring guidance. Proposal creation receives wording, deadlines, restrictions and response destinations. These prompts use the reviewed register instead of the original raw request once a register is approved. Include relevant background manually if the scanner misses it. Excluded or superseded clauses, owner names, change reasons and evidence notes are omitted from the register payload. A buyer clause cannot establish an Aberdeen credential.
- Approval retires earlier runs. A new rehearsal is explicit. Only affected rows require individual review, while the entire generation run becomes stale on a register change. Automatic selective regeneration and final export enforcement are still pending.

## Verification and limits

101 automated checks passed across 47 PostgreSQL and integration checks, 47 unit and regression checks and 7 offline browser checks. A separate offline demonstration passed through version 9 with all three files confirmed and no remaining review flags. TypeScript, lint and the local production build passed. The existing export file tracing warning remains.

The browser test used synthetic files, a simulated pilot, actual route handlers and disposable PostgreSQL. It verified suggestion prefill, amendment history, conflict handling and access denial. A simulated five-stage run used the approved version, paused at the strategy checkpoint and omitted superseded wording. A later edit during execution prevented a late result from saving. The strategy and proposal adapters were separately intercepted at the model boundary with network calls disabled. This verifies request construction. Draft quality and live provider behavior are untested.

The local fixture requires both standalone SQL scripts. The integration harness loads them in a disposable database. No hosted migration is included. To exercise the browser path, the existing local test harness uses PURSUIT_TEST_INTAKE_UI set to 1 for the test process. Register approval limits serialized input to 68,000 characters and rejects oversize snapshots. Cross-location clauses, scans, tables, implied duties and contradictory language require manual review. Restrictions are recorded, without automated permission enforcement. Keep the workflow synthetic.

## Client-facing blockers

Wayfarer scoring remains open. Check R24 and section 8 against section 1 in named and masked Word page 2 and PowerPoint slide 3. A lower score is distinct from explicit rejection of a generic playbook. The new rule is a partial safeguard. Both decks also require visual confirmation that the original long fourth risk clears the slide 3 banner. Retain the original evidence and compare the Word renders.
