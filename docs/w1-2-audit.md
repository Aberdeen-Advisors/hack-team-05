# Pursuit Accelerator | W1.2 Batch E

**Local engineering checkpoint, December 25, 2026.** The PostgreSQL path remains opt-in. No change to hosted storage, Preview, Production, the original Armory or the QA package. Changes remain uncommitted on feature/w1-2-access-persistence-versioning.

## W1.2-09 confirmed

Batch D implemented history, comparison, merge and restore. The original 29 PostgreSQL and four offline browser checks passed again before Batch E. The browser checks verify displayed revisions, preservation of conflicting drafts and field-level comparison and merge. Database and route tests cover authorized restore as a new revision, stale restore conflicts and denial to unauthorized users. Arrays are compared as whole fields.

## W1.2-10 audit and decision integrity

Migration 202612250004_audit.sql follows the first three migrations unchanged. It records successful workspace and evidence access through the repository, run starts, input versions, comments, edits, proposals, conflicts, membership operations, evidence access changes, file and finding events, checkpoint decisions, invalidations and rendered exports. Audit rows use identifiers and event metadata. The runtime cannot directly insert, update or delete audit or approval rows. Only active owners can read the audit history through the application. The trusted server supplies the subject. Infrastructure administration, denied-request monitoring and retention operations outside this repository need their own logs.

The server repository accepts explicit human confirmations. The first checkpoint requires a current strategy snapshot and access to its selected evidence. The second requires a valid first checkpoint, all five sections, the current Word and PowerPoint artifact IDs on that snapshot and no unresolved registered findings. Identical commands are idempotent. Changed materials invalidate affected decisions. Owner transfer and withdrawal of selected source access invalidate approvals. Exports recheck source authorization and current versions before and after rendering. Export events attest to successful rendering and authorization, not receipt by the user.

These are storage and authorization contracts. Paired artifact registration and findings were supplied by test fixtures. The later review screens and release workflow must populate those records and obtain explicit human decisions. Draft exports remain drafts. Neither checkpoint grants exception authority, final sign-off or submission rights.

## W1.2-11 verification

| Local suite | Passed |
|---|---:|
| PostgreSQL 17.12, disposable loopback cluster | 34 |
| Access policy and unit checks | 31 |
| Offline editor and revision browser checks | 4 |
| Cascadia-only export regression | 13 |
| Total | 82 |

The tests exercised competing confirmations, invalid or replaced files, open findings, withdrawal during rendering, revocation while an edit waited for the transaction lock, protected event history and database recovery. The first revocation test exposed continued draft access. The corrected test now checks that the response is withheld and no successful export is recorded.

TypeScript, ESLint, Git whitespace checks, local Next.js build and anonymous access checks with synthetic configuration passed. The build retained the existing dynamic tracing warning in lib/export/spine.ts and Node localStorage warning. The Cascadia checks used Node 26.5 with --js-sum-precise. Sonora and Wayfarer are deferred to final acceptance.

## Recovery and release boundaries

The migration rehearsal rolled back the fourth migration inside a transaction and retained earlier revisions. Cold restore from a stopped synthetic cluster retained a human decision and its audit record, deduplicated a replay and excluded a later permission grant. This does not establish a live downgrade or hosted disaster recovery. For future migration work, retain a verified backup, quiesce writes and reconcile post-backup changes before any restore. Keep access closed until role and source entitlements are revalidated.

W1.2 is still based on fb498a8. Reconcile the separately deployed Sprint 0 fixes at b43365b before any release candidate. Live Entra, hosted PostgreSQL, model calls and end-to-end release approval were outside this local checkpoint.
