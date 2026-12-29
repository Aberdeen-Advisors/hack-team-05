# Pursuit Accelerator | W2.1 local checkpoint

**Decision** — Continue Wave 2 locally. W1.4 and hosted W1.3 remain deferred. No configuration changes, push, deployment, paid inference or hosted writes. Incremental spend was $0. The uncommitted checkout includes prior W1.3 changes at base b84e97b.

## Review the example

Open W21-Review.html offline. Choose Open register, then Review R2. Select Amendment.txt, use the entire passage, change the original ID to 2, supply a reason and save. Review the two flagged entries and expand revision history. R2 keeps its identity as the scoring language changes. R4 needs Finance review because it depends on R2. R3 uses the same original number in another file and remains unchanged. Section 1 retains its separate rejection rule.

The example runs the register component and rules in memory with three synthetic files. It has no upload or network access. Refreshing resets it. The application uses a separate local database and supports uploads.

## Local implementation

- An owner can register up to 12 files per 4 MB batch. A package is limited to 25 files and 500,000 extracted characters. PDF citations use pages, DOCX uses extracted paragraphs, and UTF-8 TXT and Markdown use lines. The register retains extracted text, a content digest, file name, version, priority and declared restrictions. It does not archive the original binary.
- Each entry has a stable internal ID, original source ID if available, location and exact quote. Owner-supplied fields record classification, consequences, mandatory status, owner, deadline, dependencies, workstream, response format, evidence reference, coverage and document destinations.
- Cross-file changes require higher priority and a reason. Repeated source numbers require explanation. A contractual deliverable cannot become an activity. Missing targets, circular dependencies, invalid quotes, duplicate files and stale writes are rejected. Changed source terms flag the revised entry and transitive dependents for human review. Review the affected entries before confirming each with a reason.
- The existing local fixture guard restricts the screen and API to disposable standalone use. The new SQL script is outside hosted migrations. The authorized W1.2 transaction lock serializes writes. Row security and append-only change records protect the register.

## Verification

47 PostgreSQL and integration checks, 44 unit and regression checks, and 7 offline browser checks passed. The integration suite used an offline Edge page, intercepted requests routed to actual handlers, a simulated pilot identity and disposable PostgreSQL. It exercised two-file upload, correction, reload, owner denial and concurrent edits returning one success and one conflict. PDF and Word extraction passed separately. The standalone demo passed an additional Edge walkthrough. TypeScript, lint and local Next.js build passed. An existing dynamic file tracing warning remains in the export code.

To reproduce the integration checks use the W1.3 disposable test harness with PURSUIT_TEST_INTAKE_UI set to 1 for the test process and Playwright and Edge available. Run `node --import tsx --test tests/postgres/persistence.test.ts`. The harness installs the local SQL and discards the test database. No hosted migration is included.

## Remaining work before acceptance

The owner selects passages, assigns labels and resolves competing clauses manually. The checks validate local text matches within one source location. They cannot verify interpretation, detect every contradiction, recover scans or prove extraction completeness. Restrictions are recorded for review. Evidence references remain unverified. There is no automatic flow into generation or exports. Add cross-location citations, source metadata corrections, completeness review and a reviewed snapshot for downstream use before connecting later stages. Prioritize a local demonstration that an amendment invalidates only affected decisions. Keep live evidence gated by W1.4.

Both Wayfarer findings remain open. Verify section 8's lower score against R24 and preserve section 1's explicit rejection of generic playbooks, in named and masked Word page 2 and deck slide 3. Use the original long fourth risk to visually confirm the slide 3 banner clears the full no-guarantee-of-award line in both decks. Check paired Word renders and retain original QA evidence.
