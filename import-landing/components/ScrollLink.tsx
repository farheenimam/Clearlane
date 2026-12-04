"use client";

import type { AnchorHTMLAttributes, MouseEvent } from "react";
import { getLenis } from "@/lib/lenis";

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & { href: string };

/** Anchor that smooth scrolls through Lenis, and falls back to native behaviour. */
export default function ScrollLink({ href, onClick, children, ...rest }: Props) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || href.length < 2 || !href.startsWith("#")) return;
    const target = document.querySelector<HTMLElement>(href);
    if (!target) return;
    e.preventDefault();
    const lenis = getLenis();
    if (lenis) {
      lenis.scrollTo(target, { duration: 1.6 });
    } else {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
    }
    history.replaceState(null, "", href);
  };

  return (
    <a href={href} onClick={handle} {...rest}>
      {children}
    </a>
  );
}
