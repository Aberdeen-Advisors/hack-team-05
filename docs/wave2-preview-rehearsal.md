# Wave 2 Preview compatibility | Local release checkpoint

**Local decision — ready for a read-only hosted preflight. Keep Preview on the current build pending review.** This supersedes the local compatibility blocker in the earlier release plan. There was no connection to hosted services, deployment, push, new paid usage or persistent setting change.

## What changed

The pilot is limited to one reserved Alder Lane retail controls exercise. Its five fixed responses save in two transactions. The first stops at strategy review with three stages. The second saves the final two only after a current Bid and explicit owner approval. Request retries do not duplicate stages. The exercise has no live worker, model selection, Armory search or Upstash dependency. It accepts only the supplied source. Notes, decisions and edits still permit text, so use synthetic content throughout.

The server requires the Preview namespace, Vercel Preview environment, branch `feature/entra-sign-in`, a subject listed in the server-only `PURSUIT_WAVE2_PILOTS` setting, an active pilot and the appropriate pursuit membership. No pilot list has been configured. The existing local fixture guard remains separate. Other pursuits retain their W1.2 workflow. The reserved ID is `6bc2e0ab-d392-4d6f-a8c4-e2f3751fd882`. Only internal exports are allowed for that record.

## Database rehearsal

- The operator-only `migrateWave2` function in `scripts/migrate-wave2.ts` checks ownership of both Preview schemas and verifies the four W1.2 migration digests. It runs under a transaction with an advisory lock and a five-second lock timeout. It is never invoked on app startup.
- The versioned extension `scripts/preview-wave2/001_synthetic.sql` adds six record tables, taking the local Preview schema from 23 to 29 tables, plus a version view and a separate migration ledger in `pursuit_preview_history`. Its SHA-256 with LF endings is `e7ed849bc943d15cb06e0e8ea0078f66e6ac86deff4c0342b8cc40a54da4b92c`.
- New tables are restricted to the exercise ID. Additional restrictive policies on existing Preview pursuit, membership, input, run and attempt tables keep the exercise away from older app transactions. The four existing migration files remain unchanged. Review these policies before hosted application.
- A deliberate collision rolled back the attempted extension. Retrying on a clear baseline succeeded. A repeat applied zero changes. The runtime login and Production operator were denied migration authority. Existing W1.2 records remained readable. The local Production schema stayed at 23 tables.
- Local backups and restores independently recovered Preview and Production. The restored Preview retained the completed run, two qualification decisions, two evidence events, one trace review and two run events. No exercise usage rows were written. Neighbor controls used synthetic QualifyIQ and UNDA stand-ins and a separate migration ledger. These tests do not establish live permissions or backup coverage.

## Pilot results

The test used real application handlers and a disposable loopback PostgreSQL database. It substituted the identity provider and connection transport. Branch and role denials, missing pilot access, disabled access, old execution paths, file upload, model override, stale approvals and client-mode exports were tested. Named and masked Word and PowerPoint downloads contained the five-business-day commitment. The masked files omitted the buyer and all four files excluded the synthetic evidence identity. Withdrawing evidence reopened the gap without replacing the saved draft.

Prior Wayfarer scoring and slide layout fixes remain in the cumulative source. The current test did not repeat visual Office inspection or test a live model.

## Next gates

1. Read-only preflight. Compare live Git heads, protected Preview alias, immutable deployment and branch settings to the last recorded W1.2 base `b84e97b`. Verify Entra callback, ownership, runtime role, grants, original migration checksums, reserved ID availability, backup scope and current platform headroom. Stop on drift, unexpected cost or missing access.
2. After separate approval, retain the current deployment and Preview-only backup, apply the reviewed extension with pilot access closed and verify neighboring grants and records. Never run the standalone fixture SQL against Internal Apps.
3. After authorization for configuration and deployment, scope the new pilot list to the exact Preview branch. Keep the local fixture flag absent. Confirm branch metadata is available. Push only the reviewed candidate to the existing Preview branch after accounting for automatic deployment. Verify W1.2 access before provisioning the exercise. The one-time seed uses `exerciseRecord()` and the approved owner’s scoped `savePursuit`. It has no public seed route. Share the reserved workspace link only with approved pilot members.
4. Recheck sign-in, saved legacy pursuits, isolation, both modes, denial paths and zero Gateway activity. No client release, live generation, hosted W1.3 worker, W1.4, Production migration or additional infrastructure is included.

**Rollback.** Stop pilot writes, preserve audit history and restrict access to the affected deployment. Restore the verified prior Preview alias and verify the old app cannot open the exercise. Removing a setting alone may leave an existing deployment active. Retain additive tables for reconciliation. Use an isolated Preview restore for targeted repair only if authorized. Do not rewind Internal Apps, change Production or redirect Supabase-only records to the older Upstash fallback.
