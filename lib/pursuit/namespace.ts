// Server settings only. Never derive these identifiers from requests or tenant data.
export type Namespace = "standalone" | "preview" | "production";

export function namespace(value: unknown, deployment?: string): Namespace {
  if (value === undefined || value === "standalone") return "standalone";
  if (value !== "preview" && value !== "production") throw Error("Invalid Pursuit namespace");
  if (deployment && deployment !== value) throw Error("Pursuit deployment mismatch");
  return value;
}

export function scopeFor(target: Namespace) {
  const env = namespace(target);
  const legacy = env === "standalone";
  const schema = legacy ? "pursuit" : "pursuit_" + env;
  const seed = legacy ? 0 : env === "preview" ? 1 : 2;
  return {
    schema, history: schema + "_history", runtime: schema + "_runtime",
    login: legacy ? null : schema + "_app", lock: 12 + seed,
    // Only trusted SQL templates pass through this compiler. Bind values separately.
    // Preserve historical migration files, including schema references inside function bodies.
    sql(text: string) {
      if (legacy) return text;
      return text.replace(/\bpursuit_runtime\b/g, schema + "_runtime")
        .replace(/\bpursuit\b/g, schema)
        .replace(/hashtextextended\(([^()]+),0\)/g, `hashtextextended($1,${seed})`);
    },
  };
}
