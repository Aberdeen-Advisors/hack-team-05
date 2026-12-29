import assert from "node:assert/strict";
import test from "node:test";
import { pilotFromClaims } from "./policy";
import { canAccessPursuit, type AccessGrant, type AccessRequest } from "./pursuit-access";

const tenant = "11111111-1111-4111-8111-111111111111";
const oid = "22222222-2222-4222-8222-222222222222";
const pursuit = "33333333-3333-4333-8333-333333333333";
const other = "44444444-4444-4444-8444-444444444444";
const now = 1000;
const claims = { tid: tenant, oid, roles: ["Pursuit.User"], exp: 600, acct: 0 };
const pilot = pilotFromClaims(claims, tenant, now)!;
const view: AccessRequest = { pursuitId: pursuit, action: "view" };
const owner: AccessGrant = {
  subject: pilot.owner, pursuitId: pursuit, pilotAssigned: true,
  active: true, role: "owner", sections: [],
};

test("pilot eligibility and active membership are separate requirements", async () => {
  const memberOnly = pilotFromClaims({ ...claims, roles: [] }, tenant, now, "members");
  assert.ok(memberOnly);
  assert.equal(await canAccessPursuit(memberOnly, view,
    async () => ({ ...owner, pilotAssigned: false }), () => now), false);
  assert.equal(await canAccessPursuit(pilot, view, async () => null, () => now), false);
  assert.equal(await canAccessPursuit(pilot, view, async () => owner, () => now), true);
});

// Expected permissions in owner, contributor, reviewer, unassigned order.
const matrix = [
  ["execute",          true, false, false, false],
  ["reset",            true, false, false, false],
  ["view",             true, true,  true,  false],
  ["editSection",      true, true,  false, false],
  ["proposeEvidence",  true, true,  false, false],
  ["verifyEvidence",   true, true,  true,  false],
  ["comment",          true, true,  true,  false],
  ["invite",           true, false, false, false],
  ["assign",           true, false, false, false],
  ["confirmStrategy",  true, false, false, false],
  ["confirmReview",    true, false, false, false],
  ["readAudit",        true, false, false, false],
  ["internalDraft",    true, true,  false, false],
  ["clientDraft",      true, false, false, false],
] as const;

for (const [action, ...expected] of matrix) {
  test(action + " follows the four-column permission matrix", async () => {
    const roles = ["owner", "contributor", "reviewer", null] as const;
    for (const [index, role] of roles.entries()) {
      const grant = role && { ...owner, role, sections: ["scope"] };
      const request = { pursuitId: pursuit, action, sectionId: "scope" };
      assert.equal(await canAccessPursuit(pilot, request, async () => grant, () => now),
        expected[index], action + " for " + (role ?? "unassigned"));
    }
  });
}

test("a contributor cannot edit another section or omit the section", async () => {
  const read = async (): Promise<AccessGrant> => ({ ...owner, role: "contributor", sections: ["scope"] });
  for (const sectionId of ["fees", "", undefined]) {
    assert.equal(await canAccessPursuit(pilot,
      { pursuitId: pursuit, action: "editSection", sectionId }, read, () => now), false);
  }
});

test("a revoked grant blocks the next edit with the same signed-in session", async () => {
  const edit: AccessRequest = { ...view, action: "editSection", sectionId: "fees" };
  let current: AccessGrant | null = { ...owner, role: "contributor", sections: ["fees"] };
  const read = async (subject: string, id: string) => {
    assert.equal(subject, pilot.owner);
    assert.equal(id, pursuit);
    return current;
  };
  assert.equal(await canAccessPursuit(pilot, edit, read, () => now), true);
  current = { ...current, sections: [] };
  assert.equal(await canAccessPursuit(pilot, edit, read, () => now), false);
  current = { ...owner, active: false };
  assert.equal(await canAccessPursuit(pilot, view, read, () => now), false);
  current = null;
  assert.equal(await canAccessPursuit(pilot, edit, read, () => now), false);
});

test("grants cannot be reused for another pursuit or person", async () => {
  const secondPilot = pilotFromClaims({ ...claims, oid: other }, tenant, now);
  for (const [action] of matrix) {
    const request = { ...view, action, sectionId: "scope" };
    assert.equal(await canAccessPursuit(secondPilot, request, async () => owner, () => now), false);
    assert.equal(await canAccessPursuit(pilot, { ...request, pursuitId: other },
      async () => owner, () => now), false);
  }
});

test("admin is not a pursuit role and owners cannot accept risk or sign off", async () => {
  const admin = pilotFromClaims({ ...claims, roles: ["Pursuit.Admin"] }, tenant, now);
  assert.ok(admin?.admin);
  for (const [action] of matrix) {
    assert.equal(await canAccessPursuit(admin, { ...view, action, sectionId: "scope" },
      async () => null, () => now), false);
  }
  for (const action of ["finalSignOff", "acceptException", "unknown", "constructor"]) {
    assert.equal(await canAccessPursuit(admin, { ...view, action } as AccessRequest,
      async () => owner, () => now), false);
  }
  for (const role of ["admin", "constructor", "unknown"]) {
    assert.equal(await canAccessPursuit(admin, view,
      async () => ({ ...owner, role } as AccessGrant), () => now), false);
  }
});

test("invalid claims, expiry and malformed pursuit IDs never reach the grant reader", async () => {
  const unexpected = async () => assert.fail("Unexpected grant lookup");
  for (const change of [{ tid: other }, { acct: 1 }, { exp: 1 }, { roles: [] }]) {
    const identity = pilotFromClaims({ ...claims, ...change }, tenant, now);
    assert.equal(await canAccessPursuit(identity, view, unexpected, () => now), false);
  }
  assert.equal(await canAccessPursuit(pilot, view, unexpected, () => pilot.until), false);
  assert.equal(await canAccessPursuit(pilot, { ...view, pursuitId: "" }, unexpected, () => now), false);
});

test("session expiry while waiting for permission cannot authorize a write", async () => {
  let time = now;
  const read = async () => { time = pilot.until; return owner; };
  assert.equal(await canAccessPursuit(pilot, { ...view, action: "assign" }, read, () => time), false);
});

test("malformed session identities and invalid expiry values fail closed", async () => {
  for (const candidate of [
    { ...pilot, owner: "" }, { ...pilot, owner: "not-an-identity" },
    { ...pilot, owner: pilot.owner + ":extra" }, { ...pilot, until: Infinity },
  ]) {
    assert.equal(await canAccessPursuit(candidate, view,
      async () => ({ ...owner, subject: candidate.owner }), () => now), false);
  }
});

test("a grant lookup failure never falls back to a previous allow", async () => {
  assert.equal(await canAccessPursuit(pilot, view, async () => owner, () => now), true);
  await assert.rejects(canAccessPursuit(pilot, view, async () => {
    throw new Error("lookup unavailable");
  }, () => now), /lookup unavailable/);
});
