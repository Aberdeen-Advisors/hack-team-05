import { getServerSession, type NextAuthOptions } from "next-auth";
import AzureAD from "next-auth/providers/azure-ad";
import { redirect } from "next/navigation";
import { pilotFromClaims, validId, type Pilot } from "./policy";

declare module "next-auth" {
  interface Session { pilot?: Pilot }
}
declare module "next-auth/jwt" {
  interface JWT { pilot?: Pilot; accessMode?: string }
}

const tenantId = process.env.ENTRA_TENANT_ID?.trim().toLowerCase() ?? "";
const clientId = process.env.ENTRA_CLIENT_ID?.trim() ?? "";
const clientSecret = process.env.ENTRA_CLIENT_SECRET ?? "";
const accessMode = process.env.ENTRA_ACCESS_MODE === "members" ? "members" : "assigned";
const readPilot = (claims: Record<string, unknown>) =>
  pilotFromClaims(claims, tenantId, Date.now(), accessMode);
export const configured = !!(validId(tenantId) && validId(clientId) && clientSecret &&
  process.env.NEXTAUTH_SECRET && process.env.NEXTAUTH_URL);

export const options: NextAuthOptions = {
  pages: { signIn: "/signin", error: "/signin" },
  secret: process.env.NEXTAUTH_SECRET,
  session: { strategy: "jwt", maxAge: 3600 },
  providers: [
    AzureAD({
      tenantId, clientId, clientSecret,
      name: "Microsoft",
      idToken: true,
      checks: ["pkce", "state", "nonce"],
      authorization: { params: { scope: "openid profile" } },
      // No Graph profile or photo request. Use the validated ID token only.
      profile: (p) => ({ id: p.sub, name: p.name ?? null, email: null, image: null }),
    }),
  ],
  callbacks: {
    signIn({ profile }) {
      return !!profile && !!readPilot(profile as Record<string, unknown>);
    },
    jwt({ token, profile }) {
      if (profile) {
        const pilot = readPilot(profile as Record<string, unknown>);
        if (!pilot) throw new Error("Pilot access required");
        token.pilot = pilot;
        token.accessMode = accessMode;
      }
      return token;
    },
    session({ session, token }) {
      const pilot = token.pilot;
      if (token.accessMode === accessMode && pilot && pilot.until > Date.now() && pilot.owner.startsWith(tenantId + ":")) {
        session.pilot = pilot;
      }
      return session;
    },
  },
};

export async function currentPilot() {
  if (!configured) return null;
  const session = await getServerSession(options);
  if (!session?.pilot) return null;
  return { ...session.pilot, displayName: session.user?.name?.trim() || "" };
}

export async function requirePilot() {
  if (!configured) redirect("/setup");
  const pilot = await currentPilot();
  if (!pilot) redirect("/signin");
  return pilot;
}
