import test from "node:test";
import assert from "node:assert/strict";
import { owns, pilotFromClaims } from "./policy";

const tid = "11111111-1111-1111-1111-111111111111";
const oid = "22222222-2222-2222-2222-222222222222";
const claims = { tid, oid, roles: ["Pursuit.User"], exp: 7200, acct: 0 };

test("member access accepts unassigned members but never grants admin implicitly", () => {
  const user = { ...claims, roles: undefined, acct: "0" };
  assert.equal(pilotFromClaims(user, tid, 1, "members")?.admin, false);
  assert.equal(pilotFromClaims(user, tid, 1, "assigned"), null);
  assert.equal(pilotFromClaims(user, tid, 1, "typo"), null);
  assert.equal(pilotFromClaims(user, oid, 1, "members"), null);
  for (const acct of [1, "1", undefined, null, false, ""]) {
    assert.equal(pilotFromClaims({ ...claims, acct, roles: ["Pursuit.Admin"] }, tid, 1, "members"), null);
  }
});

test("only assigned identities in the configured tenant are eligible", () => {
  for (const change of [{ tid: oid }, { oid: "" }, { roles: [] }, { roles: ["Other"] }, { exp: 0 }]) {
    assert.equal(pilotFromClaims({ ...claims, ...change }, tid, 1), null);
  }
  assert.equal(pilotFromClaims(claims, "common", 1), null);
  assert.deepEqual(pilotFromClaims(claims, tid, 1), { owner: tid + ":" + oid, admin: false, until: 3600001 });
  assert.equal(pilotFromClaims({ ...claims, roles: ["Pursuit.Admin"] }, tid, 1)?.admin, true);
  assert.equal(pilotFromClaims({ ...claims, exp: 5 }, tid, 1)?.until, 5000);
});

test("cross-user and legacy records stay private", () => {
  const owner = tid + ":" + oid;
  assert.ok(owns({ ownerId: owner }, owner));
  assert.ok(!owns({ ownerId: owner }, tid + ":" + tid));
  assert.ok(!owns({}, owner));
});
