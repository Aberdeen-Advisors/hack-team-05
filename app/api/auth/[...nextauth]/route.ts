import NextAuth from "next-auth";
import { configured, options } from "@/lib/auth/server";

const handler = configured
  ? NextAuth(options)
  : async () => Response.json({ error: "Sign-in unavailable" }, { status: 503 });
export { handler as GET, handler as POST };
