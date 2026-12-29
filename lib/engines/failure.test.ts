import test from "node:test";
import assert from "node:assert/strict";
import { diagnose } from "./failure";

test("nested provider errors retain useful categories without exposing payloads", () => {
  for (const [statusCode, code] of [[401,"auth"],[402,"billing"],[403,"access"],[404,"model"],[429,"rate"],[504,"timeout"]] as const) {
    const error = { lastError: { cause: { statusCode, message:"PRIVATE INPUT" } } };
    const safe = diagnose("embedding",error);
    assert.equal(safe.code,code);
    assert.equal(diagnose("generation",safe).operation,"embedding");
    assert.doesNotMatch(safe.message,/PRIVATE INPUT/);
    assert.equal(diagnose("search",error).code,"index");
  }
  assert.equal(diagnose("generation",new Error("PRIVATE INPUT")).code,"unavailable");
});
