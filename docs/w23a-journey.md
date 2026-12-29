# W2.3A | From opportunity to pursuit decision

**Design objective** — A pursuit lead should be able to tell whether to invest more effort, explain why, and identify who needs to do what next. The qualification decision and win-strategy approval remain separate.

## First walkthrough

| Moment | Lead's question | Interface response |
|---|---|---|
| Return to a pursuit | Where did we leave this? | Overview keeps the buyer, request, deadline, owner, decision and next actions together. |
| Check eligibility | Can we meet the mandatory terms? | Start with hard constraints. An impossible condition results in No-bid, independent of industry or relationship. Unconfirmed eligibility remains open. |
| Assess the work | Do we deliver what the buyer wants? | Review each workstream as owned, partner-led, excluded, outside core scope or requiring a different role. Show the portion owned by workstream count. Keep central gaps distinct from peripheral exclusions. |
| Check the business case | Is this an attractive pursuit? | Review client profile, sector, initiative, sponsor, economics, authority, delivery, governance, relationship, credentials and competitive position. Never infer a dollar threshold or a win probability. |
| Make the call | What are we deciding and why? | Show the drivers behind a recommendation. The lead records a decision, rationale, strongest reason to win, biggest risk and any conditions with an owner and due date. A strategic exception needs a reason. |
| Return after a change | Can we still rely on the decision? | Keep earlier decisions in history. Changed qualification inputs require reconfirmation. Evidence selection, proposal review and pursuit qualification have independent status. |
| Continue or stop | What happens next? | Bid opens strategy work. A conditional bid returns to its actions. No-bid pauses new work and preserves the record for review. |

## Information architecture

Overview and Qualification are the decision surfaces. Requirements shows buyer language and source locations. Evidence opens W2.2 synthetic search. Strategy and Solution show the current working assumptions. Proposal and Review pair draft paragraphs with the W2.1 trace workflow. Keep the same opportunity and navigation throughout. Use a compact section selector on narrow screens.

This first design uses an isolated fictional retail opportunity. It has no hosted adapter, persistence across reloads, email, assignments to real people, background generation or external evidence. A 70% aligned and 30% opportunistic mix is a portfolio planning goal. It never adds or subtracts points from one bid. The decision rules are proposals to validate with pursuit leads, not approved Aberdeen policy.

## Usability checks

Can the lead find the main condition without opening the RFP? Does a missing mandatory credential override an attractive client profile? Can a reviewer explain a scope gap, find a cited example and distinguish an intended outcome from a result? Can the lead tell what was decided, what changed and what remains outstanding? Watch for mistaken assumptions that qualification approves a strategy or authorizes client release.

W1.4 and hosted W1.3 remain deferred. Keep the Wayfarer scoring and slide overflow findings open until corrected and verified in both export modes.
