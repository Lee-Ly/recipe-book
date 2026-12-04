"use client";

import Link from "next/link";
import type { ReactNode } from "react";

/** Event the home list listens to: back to the full list, first page, top of the page. */
export const HOME_EVENT = "recipe-home";

/** The logo in the header: always leads to the home page, and on the home page it also clears the search and filters. */
export default function LogoLink({ children }: { children: ReactNode }) {
  return (
    <Link
      href="/"
      aria-label="Home"
      className="flex items-center gap-2"
      onClick={() => {
        window.dispatchEvent(new Event(HOME_EVENT));
        window.scrollTo({ top: 0, behavior: "smooth" });
      }}
    >
      {children}
    </Link>
  );
}
