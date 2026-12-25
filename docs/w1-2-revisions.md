# Pursuit Accelerator · W1.2 Batch D acceptance

**Ready for local engineering review.** Batch E has not started. Changes remain uncommitted on feature/w1-2-access-persistence-versioning at Sprint 0 checkpoint fb498a8.

## W1.2-07 · Revisions and snapshots

- The third migration preserves the two earlier migrations. Each prior generated result and its optional Batch C working copy become separate revisions. Previously unrecorded authors remain unknown. Runtime access to the old mutable working copies is revoked.
- Each accepted change freezes the input version, run, section revisions and accepted evidence selection revisions together. The runtime role cannot update or delete saved revisions or snapshot references. A conflict leaves the current snapshot unchanged.
- Document requests check the current saved snapshot before and after rendering. Earlier versions remain available for authorized comparison and recovery.
- A disposable migration rehearsal preserved generated and edited content. Rolling back the upgrade transaction restored the previous schema and working copy. The rehearsal did not test a production downgrade after subsequent live writes.

## W1.2-08 · Concurrent editing and recovery

| Scenario | Observed result |
| --- | --- |
| Concurrent requests against the same base | One edit became current. The other returned HTTP 409 with a stored proposal revision and current revision. An independent edit succeeded. |
| Comparison, merge and restore | The editor compared changed top-level fields and submitted a merge against the displayed revision. Restore created a new revision. A stale restore could not advance the snapshot. |
| Authorization | Reviewers could read history and could not apply a merge. Unrelated pilots were denied. |
| Late generation | A stale base, human-authored current revision or superseded run prevented a new generated commit. Exact command replay stayed idempotent. |
| Approval freshness | Accepted edits invalidate checkpoint 2. Changes to Understand, Strategize, Match or evidence invalidate both checkpoints. Starting a new run invalidates prior approvals immediately. |
| Evidence selection | Synthetic choices retained overlapping proposals and bound accepted revisions to snapshots. Reads stopped after access was revoked. This is a repository contract for later evidence workflows. |

## Verification

| Suite | Passed |
| --- | ---: |
| PostgreSQL 17.12, including 22 previous cases and 7 new ones | 29 |
| Access policy | 21 |
| Existing unit tests | 8 |
| Sprint 0 export regression | 71 |
| Sprint 0 offline editor | 2 |
| Offline revision editor and comparison | 2 |
| **Total** | **133** |

TypeScript, ESLint, git diff --check, early failure handling, reliability, isolated Next.js build and anonymous access checks passed. The build retained the existing filesystem tracing warning in lib/export/spine.ts. Node emitted an experimental localStorage warning.

## Reproduction and review

Use the isolated PostgreSQL binary setup in docs/w1-2-postgres.md. Run the full integration file in order. The harness creates random credentials and a fresh loopback cluster, closes the pools, stops PostgreSQL and removes temporary cluster files. The browser tests use local Playwright and headless Edge with offline pages.

```powershell
node --js-sum-precise --import tsx --test --test-reporter=spec tests/postgres/persistence.test.ts
node --test tests/postgres/revisions.test.mjs
```

In a PostgreSQL test workspace, finish editing and open Revision history. Refresh history after a conflict. Compare saved and selected values, check fields to take from the selected revision and choose Save merge. Arrays are chosen as whole fields. Restore selected revision recovers the entire section into a new revision.

## Boundaries

PostgreSQL remains opt-in. The existing Armory, production configuration and QA originals were preserved. All 12 protected source hashes and 14 QA hashes and permissions matched. Tests used synthetic pilots, seeded approvals, a synthetic runner and offline browser components. No authenticated end-to-end Entra session, live model, hosted migration or deployment was exercised. No final sign-off authority was added.
