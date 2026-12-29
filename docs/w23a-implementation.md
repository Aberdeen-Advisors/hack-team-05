# W2.3A local implementation

The local workspace connects Overview and Qualification to Requirements, Strategy, Evidence, Solution, Proposal, Review and Team. The standalone HTML walkthrough remains an in-memory design example. The application stores recorded decisions in PostgreSQL. Unsaved drafts live only in the open workspace.

## Decision workflow

1. Open Qualification. Check mandatory eligibility, identify workstreams and delivery roles, and document external responsibilities.
2. Review business fit, supporting notes and any strategic exception. The server calculates a recommendation. A blocking condition prevents a bid. Unresolved checks prevent an unconditional bid.
3. Record Bid, Bid with conditions or No-bid with a rationale, strongest win driver and biggest risk. A conditional bid requires a condition, lead and review date.
4. Review the saved outcome and history from Overview. Each revision retains the assessment, recommendation, decision, author, time and source versions. Reusing an older assessment requires a new rationale and appends another revision.
5. If another save wins, load the latest history, compare it with the retained draft, deliberately rebase and enter a fresh rationale. Repeated delivery of the same save does not append a duplicate.

## Permissions

| Access | Read decision and history | Record, revise or restore |
|---|---|---|
| Active pursuit owner | Yes | Yes |
| Assigned contributor or reviewer | Yes | No |
| Administrator without membership, removed member or inactive pilot | No | No |

The server checks current membership at write time. The runtime role cannot update or delete history. Treat qualification notes as visible to the entire pursuit team. Qualification does not grant strategic exception approval, approve strategy or authorize client release.

## Local scope and release decisions

The disposable PostgreSQL test harness loads `scripts/local-qualification.sql` after local intake. The route and workspace require the existing standalone local fixture. No hosted migration is included. Use `tests/postgres/persistence.test.ts` with the existing offline fixture and intake browser harness for reproduction. The browser test supplies synthetic pilot identities and routes the React component through the real qualification handler to PostgreSQL. Hosted login and live tenant behavior remain unverified for this feature.

A confirmed No-bid cancels active local jobs and blocks new starts. Earlier results remain available. Changed source versions require reconfirmation before a new start. An undecided pursuit retains the existing workflow. Conditional actions are recorded for follow-up. Automated due-date enforcement is outside this implementation.

Before Preview, decide whether every new pursuit must qualify before generation and who can clear conditions. Review the database migration and access rules separately. Hosted W1.3 and W1.4 remain deferred.

## Wayfarer client acceptance blockers

- In both buyer modes, check Word page 2 and PowerPoint slide 3. Distinguish the section 8 / R24 scoring penalty for missing brand-risk justification from the explicit section 1 rejection of a generic playbook.
- Visually inspect slide 3 in both decks. The full fourth risk about no guarantee of award must remain readable below the banner. XML text alone cannot establish visibility.

Both remain open. No paid generation or live environment change is part of this checkpoint.
