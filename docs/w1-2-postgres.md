# W1.2 Batch B | Isolated PostgreSQL validation

## Scope and decision

The local tests cover W1.2-03 and W1.2-04 at the repository boundary. The Next.js routes remain on the prototype backend. No hosted project, live login, production migration, content import, Vector write or SharePoint call is part of this test. The Sprint 0 source checkpoint is fb498a8. Batch A and B changes are local working files.

## Reproduce the test

From the application root use the locked Node dependencies and a non-administrator account. Provide a local PostgreSQL 17 bin directory containing initdb, pg_ctl and postgres, with the associated libraries and share files. The verified Windows run used PostgreSQL 17.12 from @embedded-postgres/windows-x64@17.12.0-beta.19 in an isolated work directory. This is a test tool only.

```powershell
$env:PURSUIT_TEST_PG_BIN = 'C:\path\to\postgresql\bin'
node --import tsx --test --test-reporter=spec tests/postgres/persistence.test.ts
```

Run the entire file in order. The tests share a disposable database. The optional PURSUIT_TEST_TEMP setting selects a writable parent directory. The harness creates a unique child folder, random credentials and a random loopback port. It never accepts a target database URL. Do not run this suite against a managed instance. If another process owns the random port, rerun with a fresh cluster.

## Bootstrap and ownership

The operator function migratePursuit in scripts/pursuit-migrate.ts takes an explicit migration pool. Use only a fresh, dedicated database and cluster without an existing pursuit_runtime role. Its owner needs permission to create roles and schemas. The runner takes a transaction-scoped advisory lock, verifies sorted SQL filenames and SHA-256 digests, and applies pending entries atomically. Line endings are normalized. Editing or removing applied entries fails validation. Append new files instead. Do not mix this history with another migration runner. No application startup or request invokes migrations.

The pursuit schema contains 20 tables with row security enabled. The restricted role can read active pilot and membership records for the current subject. Creation bootstraps the owner membership through a fixed-search-path trigger. Current grants allow member reads of pursuit inputs and run state and owner inserts for inputs, runs, stage results and usage. Other contracts have no application grants. The migration owner, the runtime login and business approval authority are distinct.

## Application contract

Use postgresForPilot from lib/pursuit/store.ts with a trusted, validated session and an explicitly supplied server pool. Its login must inherit pursuit_runtime and have no object ownership, role administration, superuser or row-security bypass rights. The repository refuses privileged sessions. Keep credentials outside the browser and public configuration. The transaction-local subject is supplied by the trusted server. Do not allow clients to execute arbitrary SQL, supply the subject or use the pool directly.

- savePursuit writes pursuit, creator membership and input version 1 together. Preserve the same UUID and creation time across retries. Changed payloads using that identity fail.
- loadPursuit returns the latest visible input or null. Infrastructure errors propagate without a legacy fallback.
- saveStage takes a stable run ID, command ID and input version. One transaction persists the run, committed result, source metadata and optional usage. Identical replay is safe. Conflicting replay is rejected. Deliberate reruns use new IDs.
- loadCachedResults requires both pursuit and run IDs. Completion reflects all five existing stages within that run. Missing or inaccessible runs return null.

The repository does not manage worker leases, failed-attempt accounting, or the retrieval index. No existing production caller has been switched. Route enforcement, assignment workflows, revision conflicts and approval logic remain in later batches. A database membership read never substitutes for per-action authorization.

## Recovery and rollback

The test first applies DDL inside a transaction, rolls it back, and confirms the table is absent. It then applies the migration, verifies replay, detects changed history and injects input and usage write failures. It verifies that no partial records remain. For recovery the test closes pools, stops PostgreSQL cleanly, copies the complete cluster, restarts it, verifies committed data and adds a later record. It restores the backup to another directory, checks the original data and access restrictions again, and proves that the later record is absent. This is a same-version local cold backup rehearsal only.

For the unactivated prototype leave all routes and original storage untouched. For isolated evaluation use a new empty instance to replay migrations or restore a verified backup into a separate instance. If a future migration fails, let its transaction roll back and compare history before retrying. After any future cutover, freeze writes and reconcile changes since the last verified backup before changing destinations. Never overwrite legacy data or silently write to Vector on a database error.

## Outstanding requirements before any real-data use

| Decision | Required evidence |
| --- | --- |
| Hosting and region | IT approves a dedicated Pursuit Supabase project, region, data residency and separation from QualifyIQ. |
| Identity and secrets | Test managed role creation, connection pooling, encrypted transport, secret rotation and permissions with the approved environment. |
| Recovery | Agree recovery time and recovery point objectives, retention and backup frequency. Measure managed restore and verify isolation before use. |
| Data handling | Governance approves expiry, deletion, legal hold, temporary files and audit access. Inventory active pursuits without importing or deleting them. |
| Cutover | Rehearse route checks and rollback with synthetic records. Approve migration and real-data use separately. |

Technical verifier: Codex. No hosted disaster recovery assurance or production authorization is implied.
