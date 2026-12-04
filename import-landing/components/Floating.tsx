"use client";

import { createContext, useContext, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { gsap } from "gsap";

/**
 * Cursor parallax: each FloatingElement drifts toward the pointer by its `depth`, plus a slow idle bob.
 * Adapted from 21st.dev "Parallax Floating" (danielpetho), moved from motion/react onto the GSAP ticker.
 * Off for touch pointers and reduced motion; the ticker work stops while the container is off screen.
 */
type Register = (node: HTMLElement, depth: number) => () => void;
const FloatingCtx = createContext<Register | null>(null);

export default function Floating({
  children,
  className = "",
  sensitivity = 1,
  ease = 0.06,
}: {
  children: ReactNode;
  className?: string;
  sensitivity?: number;
  ease?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const items = useRef(new Map<HTMLElement, { depth: number; x: number; y: number }>());

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || matchMedia("(pointer: coarse)").matches) return;

    const m = { x: 0, y: 0 };
    let visible = false;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      m.x = e.clientX - (r.left + r.width / 2);
      m.y = e.clientY - (r.top + r.height / 2);
    };
    const tick = () => {
      if (!visible) return;
      items.current.forEach((d, node) => {
        const s = (d.depth * sensitivity) / 20;
        d.x += (m.x * s - d.x) * ease;
        d.y += (m.y * s - d.y) * ease;
        // `translate` composes with any transform/rotate classes on the same node
        node.style.translate = `${d.x.toFixed(2)}px ${d.y.toFixed(2)}px`;
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    gsap.ticker.add(tick);
    return () => {
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      gsap.ticker.remove(tick);
    };
  }, [sensitivity, ease]);

  const register: Register = (node, depth) => {
    items.current.set(node, { depth, x: 0, y: 0 });
    return () => void items.current.delete(node);
  };

  return (
    <FloatingCtx.Provider value={register}>
      <div ref={ref} className={className}>
        {children}
      </div>
    </FloatingCtx.Provider>
  );
}

export function FloatingElement({
  children,
  className = "",
  depth = 1,
  bob = 0,
  style,
}: {
  children: ReactNode;
  className?: string;
  depth?: number;
  /** Idle float phase in seconds; each element gets a different one so they never move in step. */
  bob?: number;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const register = useContext(FloatingCtx);
  useEffect(() => {
    if (!ref.current || !register) return;
    return register(ref.current, depth);
  }, [register, depth]);

  return (
    <div ref={ref} className={`will-change-[translate] ${className}`} style={style}>
      <div className="float-bob" style={{ animationDelay: `${-bob}s` }}>
        {children}
      </div>
    </div>
  );
}
