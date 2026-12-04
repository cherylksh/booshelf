"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** One exported Figma layer: an outer box, with the image bleeding past it by `inner`. */
function Layer({ src, outer, inner }: { src: string; outer: string; inner: string }) {
  return (
    <span className={`absolute ${outer}`}>
      <span className={`absolute ${inner}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt="" className="block size-full max-w-none" />
      </span>
    </span>
  );
}

/** Ghost-librarian mark, assembled from the four exported Figma layers. */
function GhostLibrarian() {
  return (
    <span aria-hidden="true" className="relative block h-[40px] w-[36px] shrink-0">
      <Layer
        src="/figma/ghost.svg"
        outer="inset-[10%_19.44%_11.25%_17.87%]"
        inner="inset-[-2.54%_-3.55%_-2.54%_-3.54%]"
      />
      <Layer
        src="/figma/spectacles.svg"
        outer="inset-[34.5%_27.22%_42.5%_27.22%]"
        inner="inset-[-7.07%_-3.96%_-8.15%_-3.96%]"
      />
      <Layer
        src="/figma/closed-book.svg"
        outer="bottom-[20%] left-1/2 right-[20.83%] top-[62.5%]"
        inner="inset-[-10.71%_-7.14%]"
      />
      <Layer
        src="/figma/holding-hand.svg"
        outer="inset-[66.25%_44.44%_26.25%_33.33%]"
        inner="inset-[-25.01%_-9.37%_-25%_-9.38%]"
      />
    </span>
  );
}

const LINK_BASE = "border-b-2 py-[10px] text-sm";
const ACTIVE = `${LINK_BASE} border-cat-green font-bold text-cat-green`;
const IDLE = `${LINK_BASE} border-transparent text-cat-muted hover:text-cat-ink`;
const TABS = [
  { href: "/", label: "Ask the librarian", match: (p: string) => p === "/" || p.startsWith("/ask") },
  { href: "/drawer", label: "The drawer", match: (p: string) => p.startsWith("/drawer") || p.startsWith("/item") },
  { href: "/add", label: "Add receipts", match: (p: string) => p.startsWith("/add") },
] as const;
/** Top bar: wordmark, primary navigation (current tab underlined), household label. */
export function SiteNav() {
  const pathname = usePathname() ?? "/";
  return (
    <nav
      aria-label="Primary"
      className="flex flex-wrap items-center gap-x-[54px] gap-y-3 border-b border-cat-line bg-cat-card px-6 py-6 md:px-14"
    >
      <Link href="/" className="flex items-center gap-3">
        <GhostLibrarian />
        <span className="font-display text-[30px] font-bold leading-none text-cat-ink">Booshelf</span>
      </Link>
      <div className="flex items-center gap-8">
        {TABS.map((tab) => {
          const active = tab.match(pathname);
          return (
            <Link key={tab.href} href={tab.href} aria-current={active ? "page" : undefined} className={active ? ACTIVE : IDLE}>
              {tab.label}
            </Link>
          );
        })}
      </div>
      <p className="ml-auto hidden font-typewriter text-[13px] text-cat-ink md:block">HOUSEHOLD NO. 014</p>
      <p className="text-sm font-bold text-cat-ink">The Hawthorn house</p>
    </nav>
  );
}
export default SiteNav;
