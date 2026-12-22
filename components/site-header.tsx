import Image from "next/image";
import Link from "next/link";
import { brand } from "@/lib/branding";

export function SiteHeader({ name }: { name: string }) {
  const parts = name.split(/\s+/);
  const initials = [parts[0], parts.length > 1 ? parts.at(-1) : ""]
    .map((part) => Array.from(part ?? "")[0] ?? "")
    .join("").toUpperCase();
  return (
    <header className="border-b border-border/60 bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-40">
      <div className="mx-auto flex h-20 max-w-6xl items-center justify-between gap-3 px-3 sm:px-6">
        <Link href="/" className="flex items-center gap-4">
          <Image
            src={brand.logos.primarySvg}
            alt={`${brand.companyName} logo`}
            width={144}
            height={32}
            priority
          />
          {/* Product identity lockup — pursuit icon + product name */}
          <span className="hidden items-center gap-2.5 border-l border-border pl-4 xl:flex">
            <Image
              src={brand.logos.productIconPng}
              alt=""
              width={52}
              height={52}
              priority
            />
            <span className="text-base font-semibold tracking-tight text-aberdeen-blue">
              {brand.productName}
            </span>
          </span>
        </Link>
        <nav className="hidden items-center gap-5 text-sm font-medium text-onyx/80 md:flex">
          <Link
            href="/#engines"
            className="hover:text-aberdeen-blue transition-colors"
          >
            Engines
          </Link>
          <Link
            href="/#how"
            className="hover:text-aberdeen-blue transition-colors"
          >
            How it works
          </Link>
          <Link
            href="/roadmap"
            className="hover:text-aberdeen-blue transition-colors"
          >
            Roadmap
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full bg-aberdeen-blue px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-verdigris"
          >
            New pursuit →
          </Link>
        </nav>
        <div className="flex shrink-0 items-center gap-3 text-aberdeen-blue">
          {initials && (
            <span title={name} className="flex items-center gap-2">
              <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-verdigris/20 text-sm font-semibold">{initials}</span>
              <span className="sr-only lg:not-sr-only lg:max-w-36 lg:truncate lg:text-sm lg:font-medium">{name}</span>
            </span>
          )}
          <Link prefetch={false} className="text-sm font-medium hover:underline" href="/api/auth/signout">Sign out</Link>
        </div>
      </div>
    </header>
  );
}
