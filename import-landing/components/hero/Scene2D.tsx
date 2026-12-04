"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import type { SceneState } from "@/lib/hero";

/**
 * Mobile version of the port scene: layered 2D SVG with parallax, driven by the same SceneState
 * as the 3D scene. Cheap to draw, so it holds 60fps on mid range phones.
 * viewBox is portrait (400 x 800). Sea line sits at y 520, quay top at y 640.
 */

const SHIP_COLORS = ["#2d3a43", "#37454f", "#42525d", "#4f606b", "#8f8d85", "#2a353d"];

// deterministic stack layout
const stacks: { x: number; y: number; c: string }[] = [];
(() => {
  let s = 5;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 10; i++) {
    const n = 2 + Math.round(Math.sin((i / 9) * Math.PI) * 1.6 + r());
    for (let k = 0; k < n; k++) stacks.push({ x: 50 + i * 27, y: 438 - k * 22, c: SHIP_COLORS[Math.floor(r() * SHIP_COLORS.length)] });
  }
})();

const streaks = Array.from({ length: 26 }, (_, i) => ({
  x: ((i * 97) % 1000) - 300,
  y: 530 + ((i * 41) % 100),
  w: 30 + ((i * 53) % 90),
  o: 0.05 + ((i * 7) % 8) / 100,
}));

const lights = Array.from({ length: 22 }, (_, i) => ({ x: ((i * 131) % 460) - 30, y: 505 + ((i * 17) % 12) }));

export default function Scene2D({ state, active }: { state: SceneState; active: { current: boolean } }) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const $ = <T extends SVGElement>(sel: string) => svg.querySelector(sel) as T;
    const scene = $<SVGGElement>(".s2-scene");
    const streakG = $<SVGGElement>(".s2-streaks");
    const ship = $<SVGGElement>(".s2-ship");
    const crane = $<SVGGElement>(".s2-crane");
    const box = $<SVGGElement>(".s2-box");
    const spreader = $<SVGGElement>(".s2-spreader");
    const doorL = $<SVGGElement>(".s2-door-l");
    const doorR = $<SVGGElement>(".s2-door-r");
    const glow = $<SVGRectElement>(".s2-glow");
    const cableL = $<SVGLineElement>(".s2-cable-l");
    const cableR = $<SVGLineElement>(".s2-cable-r");

    const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
    const sm = (t: number) => t * t * (3 - 2 * t);

    const tick = () => {
      if (!active.current) return;
      svg.style.opacity = String(clamp(state.canvas, 0, 1));
      if (state.canvas < 0.01) return;

      // ship crosses the frame, sea streaks drift at a different rate (parallax)
      const shipX = -430 + ((state.ship + 80) / 165) * 880;
      ship.setAttribute("transform", `translate(${shipX} 30)`);
      streakG.setAttribute("transform", `translate(${-state.ship * 0.5} 0)`);

      // slow push towards the container for the last camera move
      const push = 1 + 0.75 * sm(clamp(state.cam - 2, 0, 1));
      scene.setAttribute("transform", `translate(200 560) scale(${push}) translate(-200 -560)`);

      // crane is a foreground silhouette that comes forward after the ship has passed
      crane.style.opacity = String(sm(clamp((state.cam - 0.7) / 0.6, 0, 1)));

      // container lowering and spreader
      const dy = -(1 - state.drop) * 330;
      box.setAttribute("transform", `translate(0 ${dy})`);
      const sy = dy - state.lift * 200;
      spreader.setAttribute("transform", `translate(0 ${sy})`);
      const cableEnd = 498 + sy;
      cableL.setAttribute("y2", String(cableEnd));
      cableR.setAttribute("y2", String(cableEnd));

      // doors swing open (scaled towards their hinges), light spills out
      const sx = Math.max(0.12, 1 - state.doors * 0.88);
      doorL.setAttribute("transform", `translate(140 0) scale(${sx} 1) translate(-140 0)`);
      doorR.setAttribute("transform", `translate(260 0) scale(${sx} 1) translate(-260 0)`);
      glow.style.opacity = String(state.glow);
    };

    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
    };
  }, [state, active]);

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 400 800"
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="s2glow" cx="50%" cy="50%" r="60%">
          <stop offset="0%" stopColor="#FF9F62" stopOpacity="1" />
          <stop offset="55%" stopColor="#F07A2E" stopOpacity="0.55" />
          <stop offset="100%" stopColor="#F07A2E" stopOpacity="0" />
        </radialGradient>
      </defs>

      <g className="s2-scene">
        {/* sea */}
        <rect x="-200" y="520" width="800" height="300" fill="#131b20" />
        <g className="s2-streaks">
          {streaks.map((s, i) => (
            <rect key={i} x={s.x} y={s.y} width={s.w} height="1.4" fill={`rgba(243,240,232,${s.o})`} />
          ))}
        </g>
        {lights.map((l, i) => (
          <circle key={i} cx={l.x} cy={l.y} r="1.2" fill="#FF9F62" opacity="0.75" />
        ))}

        {/* ship */}
        <g className="s2-ship">
          <path d="M0 430 L0 500 L330 500 L372 430 Z" fill="#0f161a" />
          {stacks.map((s, i) => (
            <rect key={i} x={s.x} y={s.y} width="25" height="21" fill={s.c} stroke="rgba(240,122,46,0.28)" strokeWidth="0.6" />
          ))}
          <rect x="4" y="362" width="34" height="68" fill="#1c262c" />
          {[0, 1, 2, 3].map((i) => (
            <rect key={i} x={9 + i * 7} y={376} width="4.5" height="3.5" fill="#FF9F62" />
          ))}
          {[0, 1, 2, 3].map((i) => (
            <rect key={i} x={9 + i * 7} y={388} width="4.5" height="3.5" fill="#FF9F62" />
          ))}
        </g>

        {/* quay */}
        <rect x="-200" y="640" width="800" height="200" fill="#1a2328" />
        <rect x="-200" y="640" width="800" height="1.6" fill="#F07A2E" opacity="0.55" />
        <rect x="140" y="640" width="120" height="1.4" fill="#FF9F62" />

        {/* crane */}
        <g className="s2-crane" style={{ opacity: 0 }}>
          <rect x="60" y="180" width="14" height="460" fill="#16181C" stroke="rgba(240,122,46,0.28)" strokeWidth="0.8" />
          <rect x="326" y="180" width="14" height="460" fill="#16181C" stroke="rgba(240,122,46,0.28)" strokeWidth="0.8" />
          <rect x="52" y="166" width="296" height="22" fill="#16181C" stroke="rgba(240,122,46,0.28)" strokeWidth="0.8" />
          <rect x="170" y="190" width="60" height="18" fill="#1F2228" />
          <circle cx="67" cy="158" r="4" fill="#FF9F62" />
          <circle cx="333" cy="158" r="4" fill="#FF9F62" />
          <line className="s2-cable-l" x1="180" y1="208" x2="145" y2="498" stroke="#6b7a83" strokeWidth="1" />
          <line className="s2-cable-r" x1="220" y1="208" x2="255" y2="498" stroke="#6b7a83" strokeWidth="1" />
        </g>

        {/* spreader and container (both lowered by the timeline) */}
        <g className="s2-spreader">
          <rect x="135" y="498" width="130" height="10" fill="#151c20" />
        </g>
        <g className="s2-box">
          <rect x="140" y="510" width="120" height="130" fill="#1F2228" stroke="#F07A2E" strokeOpacity="0.6" strokeWidth="1" />
          <rect x="146" y="516" width="108" height="118" fill="#0e1418" />
          <rect className="s2-glow" x="146" y="516" width="108" height="118" fill="url(#s2glow)" style={{ opacity: 0 }} />
          <g className="s2-door-l">
            <rect x="140" y="510" width="60" height="130" fill="#3d4d58" stroke="rgba(240,122,46,0.5)" strokeWidth="0.8" />
          </g>
          <g className="s2-door-r">
            <rect x="200" y="510" width="60" height="130" fill="#3d4d58" stroke="rgba(240,122,46,0.5)" strokeWidth="0.8" />
            <text x="230" y="540" textAnchor="middle" fontSize="8" fill="rgba(243,240,232,0.75)" fontFamily="monospace">
              TXQU
            </text>
            <text x="230" y="551" textAnchor="middle" fontSize="8" fill="rgba(243,240,232,0.75)" fontFamily="monospace">
              804512 3
            </text>
          </g>
        </g>
      </g>
    </svg>
  );
}
