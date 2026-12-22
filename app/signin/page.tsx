import Image from "next/image";
import { redirect } from "next/navigation";
import { configured, currentPilot } from "@/lib/auth/server";
import { brand } from "@/lib/branding";
import { MicrosoftButton } from "./microsoft-button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in | Aberdeen Pursuit Accelerator" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  if (!configured) redirect("/setup");
  if (await currentPilot()) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center bg-aberdeen-blue/[0.04] px-4 py-10">
      <section className="w-full max-w-md rounded-2xl border border-aberdeen-blue/10 bg-white px-6 py-10 text-center shadow-sm sm:px-10 sm:py-12">
        <Image src={brand.logos.primarySvg} alt={brand.companyName} width={178} height={40} priority className="mx-auto h-auto" />
        <div className="mx-auto my-7 h-1 w-10 rounded-full bg-verdigris" />
        <h1 className="text-2xl font-semibold tracking-tight text-aberdeen-blue sm:text-[28px]">{brand.productName}</h1>
        <p className="mt-2 mb-7 text-sm text-onyx">Use your Aberdeen work account to sign in.</p>
        {error && <p role="alert" className="mb-4 text-sm text-red-800">
          {error === "AccessDenied" ? "This account doesn’t have access. Check your account or contact your administrator." : "Sign-in was interrupted. Please try again."}
        </p>}
        <MicrosoftButton />
        <p className="mt-6 text-xs text-onyx/80">For internal use only</p>
      </section>
    </main>
  );
}
