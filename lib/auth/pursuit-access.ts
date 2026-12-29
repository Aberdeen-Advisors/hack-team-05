import { validId, type Pilot } from "./policy";

export type AccessGrant = {
  subject: string;
  pursuitId: string;
  pilotAssigned: boolean;
  active: boolean;
  role: "owner" | "contributor" | "reviewer";
  sections: readonly string[];
};

// Role permissions never confer final sign-off or exception authority.
type Action = "qualify" | "execute" | "reset" | "view" | "editSection" | "proposeEvidence" | "verifyEvidence" |
  "comment" | "invite" | "assign" | "confirmStrategy" | "confirmReview" | "readAudit" | "internalDraft" | "clientDraft";

export type AccessRequest = { pursuitId: string; action: Action; sectionId?: string };

const review: readonly Action[] = ["view", "verifyEvidence", "comment"];
const contribute: readonly Action[] = [...review, "editSection", "proposeEvidence", "internalDraft"];
const permissions: Record<AccessGrant["role"], readonly Action[]> = {
  reviewer: review,
  contributor: contribute,
  owner: [...contribute, "qualify", "execute", "reset", "invite", "assign", "confirmStrategy", "confirmReview", "readAudit", "clientDraft"],
};

// Both the validated session and the live grant reader are server inputs.
// Never deserialize a client's role, assignment or section list as authority.
type ReadGrant = (subject: string, pursuitId: string) => Promise<AccessGrant | null>;

export async function canAccessPursuit(
  pilot: Pilot | null,
  request: AccessRequest,
  readGrant: ReadGrant,
  clock = Date.now,
): Promise<boolean> {
  if (!pilot || !validId(request.pursuitId) || typeof pilot.owner !== "string" ||
      !Number.isFinite(pilot.until) || !(pilot.until > clock())) return false;
  const identity = pilot.owner.split(":");
  if (identity.length !== 2 || !identity.every(validId)) return false;
  const grant = await readGrant(pilot.owner, request.pursuitId);
  if (!(pilot.until > clock()) || grant?.pilotAssigned !== true || grant.active !== true ||
      grant.subject !== pilot.owner || grant.pursuitId !== request.pursuitId) return false;
  if (!Object.hasOwn(permissions, grant.role) || !permissions[grant.role].includes(request.action)) {
    return false;
  }
  if (request.action !== "editSection") return true;
  const id = request.sectionId;
  if (typeof id !== "string" || !id.trim()) return false;
  return grant.role === "owner" || (Array.isArray(grant.sections) && grant.sections.includes(id));
}
