# W1.2 Batch A | Pursuit access policy

## Local checkpoint and recovery

Sprint 0 is preserved on feature/sprint-0-regression-protection at
fb498a8139e2dae13cc81a8a6bcb31f536bf9a1b, directly after 15fee2e.
Batch A starts at that commit on feature/w1-2-access-persistence-versioning.
To inspect or run the original checkpoint without touching uncommitted changes,
use a new, unused sibling directory from the repository root.

```sh
git worktree add --detach ../pilot-model-sprint0-review fb498a8139e2dae13cc81a8a6bcb31f536bf9a1b
git -C ../pilot-model-sprint0-review rev-parse HEAD
```

Verify the printed ID matches the checkpoint. Use the separate checkout for
the baseline and retain the W1.2 working tree for review. No database rollback,
Armory synchronization or production change is involved in this batch.

## Server contract

Call canAccessPursuit with a validated, tenant-bound session and a trusted
reader of current assignments. A session alone never confers pursuit access.
The reader must verify current pilot assignment separately from membership.
Return null for no grant. A lookup error must stop the operation. Do not
reuse an old grant or accept client-supplied roles, subject IDs or scope.
The section ID must identify the actual section being changed.

| Capability | Owner | Contributor | Reviewer | Unassigned |
| --- | --- | --- | --- | --- |
| View | Yes | Yes | Yes | No |
| Edit section | Yes | Assigned only | No | No |
| Propose evidence | Yes | Yes | No | No |
| Verify eligible evidence | Yes | Yes | Yes | No |
| Comment | Yes | Yes | Yes | No |
| Invite eligible members | Yes | No | No | No |
| Assign work | Yes | No | No | No |
| Confirm strategy | Yes | No | No | No |
| Produce authorized internal drafts | Yes | Yes | No | No |
| Control client-facing draft export | Yes | No | No | No |

Final approval and exception authority require independent authorization.
The administrator flag grants no pursuit role. Invitation target eligibility,
source permissions, export snapshot checks and write-time transactional
revalidation are separate checks for future integrations.

## Verification

Run `node --import tsx --test lib/auth/policy.test.ts lib/auth/pursuit-access.test.ts`
from the repository root. The new tests use synthetic claims, a fixed clock,
two pursuits and a replaceable in-memory grant reader. Revocation is tested on
the next call with the same session. These tests do not establish live route
enforcement, database isolation, directory propagation or stream cancellation.
The existing routes and sign-in modes are unchanged.
