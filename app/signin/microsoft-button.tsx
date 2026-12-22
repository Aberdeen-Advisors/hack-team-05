"use client";

import { signIn } from "next-auth/react";
import { useState } from "react";

export function MicrosoftButton() {
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        className="w-full cursor-pointer rounded-lg bg-aberdeen-blue px-4 py-3 text-sm font-semibold text-white transition hover:bg-aberdeen-blue/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-aberdeen-blue"
        onClick={async () => {
          setFailed(false);
          try {
            await signIn("azure-ad", { callbackUrl: "/" });
          } catch {
            setFailed(true);
          }
        }}
      >
        Sign in with Microsoft
      </button>
      {failed && <p role="alert" className="mt-3 text-sm text-red-800">Couldn’t connect to Microsoft. Please try again.</p>}
    </>
  );
}
