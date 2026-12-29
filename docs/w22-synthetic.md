# Pursuit Accelerator | W2.2 synthetic evidence search

**Local scope** — Review evidence against an approved W2.1 register. Keep W1.4, hosted W1.3, production data and external retrieval deferred. The six short case files are entirely fictional. They cannot establish Aberdeen experience or support a client claim.

## Walkthrough

Open W22-Evidence-Search.html offline. Select Search evidence. The example starts with three reviewed requirements. It runs in memory and resets when the page reloads.

| Requirement | Expected decision |
|---|---|
| R1 · Controls | Compare Willow Quay's observed five-business-day exercise with Harbor Mill's unmeasured target. Open SYN-01, record a rationale and select it. |
| R2 · Operations | Juniper Row illustrates scheduling. Its scope excludes benefits. Review the limitation and reject it if it does not support the claim. |
| R3 · Pricing | A rate card has no match. Manually inspect Brook Orchard for cost context. A manual choice leaves the gap visible. |

Return to R1, open SYN-01 again, give a rationale and simulate withdrawal. Its passage and private decision rationale disappear. Previously selected proof becomes unavailable and unrelated decisions survive. Withdrawal applies to this local pursuit and its later register versions. The demonstration contains only public fictional data and is not an access-control boundary.

## How search works

- The local application uses the existing standalone fixture guard, owner authorization and row security. It reconstructs the current approved register on each request. Only explicitly labeled synthetic files are eligible. The collection is defined in lib/synthetic/library.ts. No external model, embedding, vector store, SharePoint, Armory, hosted Supabase or Upstash connection is involved in retrieval.
- Only approved, common, current, unexpired training documents with verified passages and internal synthetic use are eligible. Reopening rechecks access, version and the quoted paragraph. Ambiguous extraction is suppressed. Selections retain the document, version and chunk reference with a content fingerprint. A changed or withdrawn source cannot be presented as verified under an earlier decision.
- Search considers each requirement within its workstream. Phrase alignment scores problem 30, scope 25, industry 15, scale 15, outcome 10 and recency 5. Age reduces points without an exclusion date. Results are grouped by direct or adjacent support and deduplicated within a requirement by engagement and document version. Scores are ranking aids, not confidence estimates.
- A target cannot score as an achieved outcome or become a direct match. Two additional searches per register evaluation are available to mandatory requirements with no initial hit. These use a fixed synonym list and remain adjacent. A gap means the synthetic library cannot establish support. No inference about real experience follows.
- The owner can select, reject, or manually link an eligible file with a reason. Manual linking does not import files, confer permission or close an unsupported gap. Local choices retain actor, timestamp, register version, requirement ID, decision sequence and post-decision coverage counts. Read-only searches do not create audit records. The intake, draft and export payloads are unchanged.

## Boundaries and next step

The browser sample tests interaction only. The separate database harness tests access and persistence using a simulated pilot. Search is a deterministic exercise on six curated examples. It has not demonstrated semantic recall on a real library, multi-user access, live permission withdrawal or client-facing quality. Information already viewed cannot be recalled. Refresh the search after changes in another session. Do not use the material outside the rehearsal.

For local W2.3, compare alternative strategies against the same requirements, record why each option is defensible, preserve a reject-all path and reopen affected choices after evidence changes. Keep live retrieval and real-client use gated by W1.4 and separate approval.

## Mandatory Wayfarer gates

1. Verify scoring wording against section 8 and R24 in both modes on Word page 2 and PowerPoint slide 3. Retain section 1's separate rejection of generic playbooks.
2. Verify the complete fourth risk clears the banner on slide 3 in both decks using the original long wording. Inspect rendered files and paired Word output. Both issues remain open.

## Reproduction

The disposable PostgreSQL harness loads scripts/local-jobs.sql, scripts/local-intake.sql and scripts/local-evidence.sql. Its W2.2 route assertions run within the W2.1 integration test when PURSUIT_TEST_INTAKE_UI is enabled in the isolated test process. Run `node --import tsx --test lib/synthetic/search.test.ts` for the labeled ranking checks. The standalone scripts do not belong in hosted migrations. The cumulative patch is a backup of the uncommitted checkout at b84e97b including previous W1.3 and W2.1 work.
