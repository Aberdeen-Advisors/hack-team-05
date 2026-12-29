# Pursuit Accelerator · W1.2 Batch C acceptance

**Decision requested** — Accept W1.2-05 and W1.2-06 for local engineering. Batch D remains paused.

Branch `feature/w1-2-access-persistence-versioning` retains Sprint 0 at `fb498a8139e2dae13cc81a8a6bcb31f536bf9a1b`. Wave 1 changes remain local and uncommitted.

## What was demonstrated

| Requirement | Observed result |
| --- | --- |
| W1.2-05 · Accountable owner | Two concurrent transfer requests produced one success and one owner. Transfer demotes the former owner to contributor. The owner cannot remove themselves. |
| Membership and assignment | Only the owner can add active same-tenant pilots, change roles, set deadlines, withdraw work or remove a member. Audit rows record actor, target, action, time and applicable task and deadline. Removing a member clears tasks and source grants. |
| Editing and review | Reviewers can comment. Contributors can save assigned engine sections only. Demotion and withdrawal remove edit rights. Strategy saves accept the workspace representation without internal evidence arrays. |
| W1.2-06 · Access boundaries | The workspace, results, team, stream, execution, reset and exports use server identity and current database permissions. An administrator without membership received the same denial as for an unknown pursuit. Revocation stopped the next stream read. |
| Creation and execution | An inactive pilot could not create a pursuit. Only the owner can explicitly start analysis or reset. Full reset creates an empty run and retains prior attempts. Partial reset requests are rejected. |
| Evidence | An eligible reviewer could find only the granted source ID and version. The owner had no implicit source grant. Rejoining did not restore access. No raw retrieval lists were included in workspace results. |
| Downloads | Word and PowerPoint generated real Office packages from saved results. The routes rejected substituted content, other pursuits, stale versions and unauthorized roles. Deactivating a pilot during rendering prevented release. |

## Verification

| Check | Result |
| --- | ---: |
| PostgreSQL 17.12, including 13 Batch B checks and 9 new integration cases | 22/22 |
| Permission matrix and session rules in pursuit-access.test.ts | 21/21 |
| Sprint 0 export regressions | 71/71 |
| Existing auth and engine unit tests | 8/8 |
| Offline browser editor regressions | 2/2 |
| Total | 124/124 |

TypeScript, ESLint, the failure and reliability scripts, isolated Next.js build and anonymous access with authentication configured and unconfigured passed. The build retains the filesystem tracing warning at lib/export/spine.ts:196. Node also warned about experimental localStorage. All 12 protected source hashes and 14 QA file hashes and permissions matched. No Armory data, QA originals, production environment files or hosted databases were changed.

## Operating boundaries

- PostgreSQL mode is opt-in via the server-only PURSUIT_DATABASE_URL. With the variable absent, existing prototype routes keep their previous behavior, including browser-supplied prototype exports. Configured PostgreSQL failures never fall back to that store. Production has not been switched.
- Use a restricted runtime login with both migrations applied by a separate migration owner in an isolated environment. Pilot eligibility and source-version grants are provisioned separately. The tenant and object IDs identify an eligible pilot. No directory provisioning or invitation emails were sent.
- The team panel is available in PostgreSQL mode. Open it to manage assignments, comment or explicitly start analysis. This batch uses engine tabs as section boundaries. Analysis runs in a request. Replay checks the saved version and current access on every pull. Live model execution, real Entra sign-in and the new team panel in an authenticated browser were outside this synthetic run. The execution test used a synthetic runner. No durable worker was introduced.
- The PostgreSQL search path returns eligible source identifiers and versions only. Automatic Armory retrieval and synchronization are disabled in this mode. Live evidence integration remains separate.
- Workspace buttons request internal drafts. The owner-only client draft API uses the existing renderer. Neither mode grants final sign-off. The version token identifies current saved content and stage attempts. Immutable history, conflict handling and restore remain for Batch D.

## Reproduction

Use the locked dependencies and the disposable PostgreSQL binary setup in docs/w1-2-postgres.md. From the project root run the whole integration file in order.

```powershell
node --js-sum-precise --import tsx --test --test-reporter=spec tests/postgres/persistence.test.ts
node --import tsx --test lib/auth/pursuit-access.test.ts
```

The suite creates its own loopback cluster, restricted application login, synthetic users and temporary database URL. It closes the pools, stops the cluster and removes its temporary directory. The evidence archive includes the passing logs and a summary of the failing tests observed before implementation.
