import type { NextConfig } from "next";
import { execFileSync } from "node:child_process";

const nextConfig: NextConfig = {
  // Disabled so the workspace SSE stream isn't double-opened + torn down by
  // Strict Mode's dev-only effect double-invoke, which would leave the client
  // with no live EventSource. Safe: prod builds don't double-invoke effects.
  reactStrictMode: false,

  // Bundle the proposal spine markdown into the export serverless function so
  // lib/export/spine.ts can read it on Vercel. Without this, the dynamic
  // fs.readFile falls back to the hardcoded DEFAULT_SPINE in production and
  // any edits to the .md files wouldn't reach the exports.
  outputFileTracingIncludes: {
    "/api/export/docx": [
      "./method/aberdeen-pursuit/references/proposal-spine.md",
      "./sample-armory/proposals/aberdeen-proposal-spine.md",
    ],
    "/api/export/pptx": [
      "./method/aberdeen-pursuit/references/proposal-spine.md",
      "./sample-armory/proposals/aberdeen-proposal-spine.md",
    ],
  },
};

export default function config(phase: string) {
  if (phase === "phase-production-build") {
    if (process.env.VERCEL_ENV !== "preview" ||
        process.env.VERCEL_GIT_COMMIT_REF !== "feature/entra-sign-in" ||
        !process.env.AI_GATEWAY_API_KEY?.trim()) {
      throw new Error("Expected the branch Preview environment and Gateway key.");
    }
    execFileSync(process.execPath, ["--import", "tsx", "-e", `
      const { embedText } = require("./lib/armory/embed.ts");
      embedText("Preview connectivity test").then(v => {
        process.exit(v.length === 1536 && v.every(Number.isFinite) ? 0 : 1);
      }).catch(() => process.exit(1));
    `], { timeout: 30000, stdio: "ignore" });
  }
  return nextConfig;
}
