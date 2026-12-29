# Pursuit Accelerator | Worker decision and Wave 2 priorities

**Recommendation** — Advance W2.1 locally now. Defer W1.4. When a hosted rehearsal is approved, trial Vercel Workflows on Preview with Supabase as the authoritative record. Use the existing database and Vercel project if plan and regional checks pass. Keep the current W1.2 path available. No provider setup has been performed.

## What to demonstrate next

1. **W2.1 intake first.** Load a synthetic RFP, appendix and addendum. Let a reviewer jump from each requirement to a file, page, number and quote. Compare original and revised clauses. Confirm replacements, flag conflicts and reopen only affected work. The new local prototype accepts reviewer-supplied clause links and page text. It checks exact passages and tracks changes. File parsing, section-number validation, semantic checking, persistence and UI remain open.
2. **W2.2 search in parallel with intake validation.** Search the current opportunity and a separately labeled synthetic proof set. Show source passages, workstream relevance, direct versus adjacent support and gaps. Buyer requirements do not establish Aberdeen experience. Keep real proof, permissions and withdrawal tests gated by W1.4.
3. **W2.3 strategy.** Compare alternatives, let the owner reject all examples, save the rationale, and reopen decisions when cited clauses change. Demonstrate the path with no usable evidence. Measure time to verify a requirement, missed changes and whether a reviewer can explain the revised strategy. Defer claims about real proof quality and client readiness.

## Hosting trade-offs

Illustrative USD for 100 five-stage pursuits, before credits or existing subscriptions. No account-specific rates, remaining allowances or reliability guarantees were verified.

| Option | Worker usage | Reliability and operational work |
|---|---:|---|
| Vercel Workflows + Supabase | ~$0.27 | Managed replay and approval waits fit the five stages. Keep business decisions in Postgres. Disable independent retries for billable steps. Requires workflow integration and a Preview rehearsal. |
| Vercel Queues + Supabase | ~$0.22 | Fits the local per-stage implementation. At-least-once delivery, beta status and message expiry require a durable scheduler, recovery scan and explicit approval resumption. Keep as fallback. |
| Trigger.dev Cloud Small 1x | ~$1.03 | Managed long-running tasks without a Vercel request deadline. The free plan lists $5 monthly credits and one day of logs. Separate provider credentials, operational access and data handling require review. |

**Assumptions.** Per pursuit use 300 aggregate execution seconds, 2 GB, 10 active CPU seconds, 10 invocations and 40 small queue operations. Illustrative Washington DC Fluid rates are $0.128 per CPU-hour and $0.0106 per GB-hour. Allow $0.60 per million invocations and the upper regional queue rate of $0.96 per million operations. Workflows adds 25 events at $0.02 per thousand plus 0.1 MB written at $0.50/GB and seven days retained at $0.50/GB-month. Trigger uses 300 seconds at $0.0000338 plus five invocations at $0.000025. These are planning assumptions, not measured resource consumption. The longest saved Wayfarer stage took about 102 seconds. Its total run took 288 seconds. Budget time per stage and keep approval idle time outside compute.

The three W1.2 runs cost $1.2355885 in total for models, equivalent to about $41.19 per 100 at the same mix. Wave 2 file volume can change this materially. Exclude shared database costs, networking, logs, retries, builds, idle capacity and any additional subscriptions. Measure actual consumption before expanding the pilot.

Pricing and behavior sources include [Vercel Workflows pricing](https://vercel.com/docs/workflows/pricing), [retention](https://vercel.com/docs/workflows/retention), [step retries and rollback](https://vercel.com/docs/workflows/concepts), [Queues delivery](https://vercel.com/docs/queues), [pinning](https://vercel.com/docs/queues/concepts), [Queues prices and limits](https://vercel.com/docs/queues/pricing), [Fluid pricing](https://vercel.com/docs/functions/usage-and-pricing), [function duration limits](https://vercel.com/docs/functions/limitations) and [Trigger.dev pricing](https://trigger.dev/pricing).

## Local verification and hosted acceptance

At base `b84e97b`, 46 PostgreSQL tests, 7 offline browser tests and 40 unit and regression checks passed. The build, lint and TypeScript checks passed. The existing export file tracing warning still needs bundle review. No hosted worker or live model was tested. Local incremental spend was $0.

Delivery now contains only run ID, stage and attempt. The database can reconstruct lost notifications. Duplicate and delayed messages cannot authorize a later stage or retry. Repeating the same approval after a lost response records one decision. A second start against the same active version is rejected. The local worker requires an explicit generator. The Sonora rehearsal used saved synthetic output.

Before any hosted change, verify account plan, region, remaining credits, access rules, data retention and limits. Use opaque identifiers in workflow state and logs. On Pro the documented seven-day payload access period allows copies to persist up to 96 days after completion. Resolve owner and environment on the server, recheck permissions and versions at delivery and commit, and keep input, results and secrets out of step returns. Implement and test scoped dispatch, a recovery scan for unsent launches, an independent stop switch checked before every provider call and provider receipt reconciliation.

Test with synthetic responses first. Close every tab, interrupt before and after dispatch, restart across a deployment, revoke access, cancel and approve twice. Require five saved results, a single owner decision, no stale commits, no automatic replay of ambiguous charges and an audit entry for every attempt. Separate live spend approval is required. For rollback stop admission and dispatch, cancel outstanding workflows on their original deployment, verify no new requests and reconcile in-flight attempts before restoring W1.2 routing. A deployment rollback alone leaves pinned runs active.

## Mandatory client-facing blockers

- **Wayfarer scoring.** Check section 8 against R24. Insufficient justification lowers the score. Preserve section 1's separate rejection of generic playbooks. Verify the corrected narrative in both modes on Word page 2 and slide 3. The synthetic distinction test does not fix generated copy.
- **Wayfarer overflow.** Reproduce the original long fourth risk before shortening it. Verify visually that the full no-guarantee-of-award line clears the banner on slide 3 in both decks. Inspect the paired Word renders. Keep original evidence unchanged.
