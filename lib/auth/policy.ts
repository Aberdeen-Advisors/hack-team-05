export type Pilot = { owner: string; admin: boolean; until: number };

const guid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export const validId = (id: unknown): id is string =>
  typeof id === "string" && guid.test(id);

export function pilotFromClaims(
  claims: { tid?: unknown; oid?: unknown; roles?: unknown; exp?: unknown; acct?: unknown },
  tenant: string,
  now = Date.now(),
  accessMode = "assigned",
): Pilot | null {
  const { tid, oid, roles = [], exp, acct } = claims;
  if (!validId(tenant) || tid !== tenant || !validId(oid) || !Array.isArray(roles)) return null;
  // Entra optional ID token claim. Missing and guest accounts fail closed.
  if (acct !== 0 && acct !== "0") return null;
  const admin = roles.includes("Pursuit.Admin");
  if (accessMode !== "members" && !admin && !roles.includes("Pursuit.User")) return null;
  if (typeof exp !== "number" || !Number.isFinite(exp) || exp * 1000 <= now) return null;
  return { owner: tenant + ":" + oid, admin, until: Math.min(exp * 1000, now + 3600000) };
}

export function owns(record: { ownerId?: string }, owner: string) {
  return !!owner && record.ownerId === owner;
}
