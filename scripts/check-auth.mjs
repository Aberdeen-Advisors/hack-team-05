// Run after next build. Only local requests, no tenant credentials required.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import assert from "node:assert/strict";

for (const enabled of [false, true]) {
  const origin = "http://127.0.0.1:49721";
  const env = { ...process.env, NEXTAUTH_URL: origin, NEXTAUTH_SECRET: randomUUID(),
    ENTRA_CLIENT_ID: randomUUID(), ENTRA_CLIENT_SECRET: randomUUID(),
    ENTRA_TENANT_ID: enabled ? randomUUID() : "", NEXT_TELEMETRY_DISABLED: "1" };
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "49721"], { env, windowsHide: true });
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Server startup timeout")), 15000);
      server.stdout.on("data", chunk => { if (/ready/i.test(String(chunk))) { clearTimeout(timer); resolve(); } });
      server.once("exit", () => {clearTimeout(timer);reject(Error("Server stopped"));});
    });
    const get = (path, method = "GET") => fetch(origin + path, { method, redirect: "manual" });
    for (const path of ["/", "/roadmap", "/workspace/example"]) {
      const res = await get(path);
      assert.equal(res.status, 307, path);
      assert.equal(new URL(res.headers.get("location"), origin).pathname, enabled ? "/signin" : "/setup");
    }
    for (const [method, path] of [
      ["GET","pursuit/example/history"],["POST","pursuit/example/history"],
      ["POST","pursuit/example/team"],["GET","pursuit/example/team"],["POST","analyze/example/stream"],
      ["POST","analyze"],["GET","analyze/example/stream"],["POST","export/docx"],
      ["POST","export/pptx"],["GET","armory/search"],["POST","armory/sync"],
      ["GET","pursuit/example/results"],["PATCH","pursuit/example/results"],["POST","pursuit/example/reset"],
    ]) assert.equal((await get("/api/" + path, method)).status, 401, path);
    assert.equal((await get("/api/armory/sync")).status, 405);
    if (enabled) {
      const entry = await get("/api/auth/signin");
      assert.equal(new URL(entry.headers.get("location"), origin).pathname, "/signin");
      const signIn = await get("/signin");
      assert.equal(signIn.status, 200);
      const html = await signIn.text();
      assert.match(html, /Sign in with Microsoft/i);
      assert.ok(html.includes("/brand/aberdeen-logo.svg"));
      assert.ok(html.includes("Pursuit Accelerator"));
      assert.match(await (await get("/signin?error=AccessDenied")).text(), /have access/);
    }
    const providers = await get("/api/auth/providers");
    assert.equal(providers.status, enabled ? 200 : 503);
    if (enabled) assert.equal((await providers.json())["azure-ad"].callbackUrl, origin + "/api/auth/callback/azure-ad");
    console.log("Anonymous access denied. Configuration present:", enabled);
  } finally {
    if (server.exitCode === null) {
      const exit = once(server, "exit");
      server.kill();
      await exit;
    }
  }
}
