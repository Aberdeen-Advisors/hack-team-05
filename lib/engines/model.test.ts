import assert from "node:assert/strict";
import test from "node:test";
import { pursuitModel } from "./model";

test("server model selection, override and rollback", (t) => {
  const original = process.env.PURSUIT_MODEL;
  t.after(() => {
    if (original === undefined) delete process.env.PURSUIT_MODEL;
    else process.env.PURSUIT_MODEL = original;
  });
  delete process.env.PURSUIT_MODEL;
  assert.equal(pursuitModel(), "anthropic/claude-sonnet-5");
  process.env.PURSUIT_MODEL = " anthropic/claude-sonnet-5.6 ";
  assert.equal(pursuitModel(), "anthropic/claude-sonnet-5.6");
  for (const invalid of ["no-provider", "/missing", "https://invalid", "a/b c"]) {
    process.env.PURSUIT_MODEL = invalid;
    assert.throws(pursuitModel, /PURSUIT_MODEL/);
  }
  process.env.PURSUIT_MODEL = " ";
  assert.equal(pursuitModel(), "anthropic/claude-sonnet-5");
});
