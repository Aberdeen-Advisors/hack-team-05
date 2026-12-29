# Pursuit Accelerator | W1.2 closure and W1.3 local development

W1.2 platform testing is closed at Preview commit `b84e97b`. Cascadia, Sonora and Wayfarer exercised the owner workflow, Supabase persistence, editing and named and masked exports. Historical Gateway charges for those three W1.2 runs were $0.397143, $0.4139275 and $0.424518, totaling $1.2355885. Shared platform charges are excluded. The W1.3 rehearsal uses local synthetic playback only.

## Client-facing acceptance remains blocked

| Open finding | Required correction | Evidence required to close |
|---|---|---|
| Wayfarer scoring accuracy | Correct the Understand risk summary. Section 8 specifies a lower score for insufficient brand-risk justification under the 30% brand and crew criterion. Preserve section 1's separate rejection of a generic retail playbook. | Compare the saved summary and R24 with both clauses. Check named and masked Word page 2 and deck slide 3, including any continuation. Reject invented penalties and retain explicit rejection language where warranted. |
| Wayfarer slide overflow | Ensure the fourth risk about no guarantee of award clears the slide 3 banner. Allow continuation for long risk lists. | Use the original long text before copy edits. Inspect rendered named and masked decks visually and check the corresponding Word output. Text extraction alone missed the obstruction. |

Keep the original QA evidence unchanged. Batch the internal provenance wording with later editorial work. Hosted second-user access, revocation, recovery and approved evidence retrieval still require independent verification before real use.

## W1.3 local design

The new owner controls enqueue a versioned run and read progress independently from the worker. Each job pins stage model IDs, method, schema and disabled retrieval. Each successful stage and its next state commit together. After Match, a current owner must approve the saved checkpoint before Design and Create. The worker holds no database transaction during generation.

A 30-second claim may be replaced before dispatch. After a dispatch marker, a lost worker leaves an uncertain outcome after lease expiry. Automatic retries are reserved for throttling, with two delays of 2 and 4 seconds. Unknown delivery requires confirmed non-execution before replay. Attempt events retain estimates, receipts and unknown costs separately. A receipt is supplied by trusted code in tests. Live provider reconciliation is still pending.

## Rehearsal and rollback

Run `node --import tsx --test tests/postgres/persistence.test.ts` with `PURSUIT_TEST_PG_BIN` pointing at local PostgreSQL binaries and `PURSUIT_TEST_TEMP` at a writable scratch directory. For the full replay set `PURSUIT_REPLAY_TEST` to the saved synthetic Sonora JSON. The suite provisions its disposable database, loads `scripts/local-jobs.sql` after W1.2 and starts child workers. Use `node --test tests/postgres/revisions.test.mjs tests/sprint0/editor.test.mjs` with Playwright and Edge for the separate offline UI tests.

The standalone worker entry is `node --import tsx scripts/local-worker.ts <pursuit-uuid> <synthetic-json-path>`. It requires `PURSUIT_LOCAL_JOBS=fixture`, a loopback fixture_app database, the local pilot subject in `PURSUIT_LOCAL_OWNER` and an opportunity named Synthetic Sonora or Synthetic Cascadia matching the file. The fixture adapter clears strategy evidence arrays in memory and disables fetch. It never opens the original Armory. The standalone SQL is outside the hosted migration path. To end a rehearsal stop the worker, unset the local flag and discard only the disposable database. No hosted rollback is needed.

## Next decision

Evaluate a managed durable workflow against a supervised PostgreSQL worker for hosting cost, least-privilege dispatch, credential renewal, scheduling and recovery. Keep the local queue experimental until that decision. A hosted trial must demonstrate tab closure and reconnection, process interruption, cancellation, one saved result per stage and reconciliation against provider receipts. Require approval before pushing, deploying, changing hosted configuration or incurring costs. Prioritize W2.1 multi-file intake and addenda while W1.4 approved evidence and withdrawal are deferred. See [worker decision and Wave 2 priorities](w13-worker-decision.md).
