"use client";
// Page motion with GSAP. One client wrapper around page content: it finds what to animate by data attributes,
// so server components only mark elements and never import GSAP themselves.
//   data-anim="head" | "card" | "item"  fade + rise in (cards in a batch as they scroll into view)
//   data-count                           count a number up to its final text ("SAR 1,250,000", "87%", "12 / 15")
//   data-bar                             SVG column grows from the baseline
//   data-line                            SVG line draws itself
//   data-arc                             donut slice sweeps in
//   data-fill                            horizontal fill grows from the start edge (RTL aware)
// Everything runs inside matchMedia("(prefers-reduced-motion: no-preference)"): with reduced motion the page is
// static, and the final values are always the real ones (animations only tween from a start state).
import { useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { useGSAP } from "@gsap/react";
import { formatCount, parseCount } from "@/lib/count";

gsap.registerPlugin(useGSAP, ScrollTrigger, DrawSVGPlugin);

/** Count an element's single text node up to its final text; returns a function that restores it. */
export function countUp(el: HTMLElement, delay: number) {
  const node = el.firstChild;
  if (!node || node.nodeType !== Node.TEXT_NODE || el.childNodes.length !== 1) return;
  const final = node.nodeValue ?? "";
  if (/\d:\d/.test(final)) return; // a clock time, not an amount
  const p = parseCount(final);
  if (!p) return;
  // Hold the final size while counting, so a value that wraps at full width does not make the card jump.
  const box = el.getBoundingClientRect();
  el.style.minHeight = `${box.height}px`;
  const done = () => { node.nodeValue = final; el.style.minHeight = ""; };
  const o = { v: 0 };
  gsap.to(o, {
    v: p.value, duration: 1.1, delay, ease: "power3.out",
    onUpdate: () => { node.nodeValue = `${p.pre}${formatCount(o.v, p.decimals, p.grouped)}${p.post}`; },
    onComplete: done,
    // If GSAP reverts this (route change, unmount), put the real text back.
    onInterrupt: done,
  });
  return done;
}

export function Motion({ children, className }: { children: ReactNode; className?: string }) {
  const scope = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useGSAP(() => {
    const root = scope.current;
    if (!root) return;
    const rtl = document.documentElement.dir === "rtl";
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const q = gsap.utils.selector(root);
      const restore: (() => void)[] = [];

      gsap.from(q('[data-anim="head"]'), { opacity: 0, y: 10, duration: 0.5, ease: "power2.out" });

      const cards = q('[data-anim="card"], [data-anim="item"]');
      gsap.set(cards, { opacity: 0, y: 14 });
      ScrollTrigger.batch(cards, {
        start: "top 95%",
        once: true,
        onEnter: (batch) => gsap.to(batch, { opacity: 1, y: 0, duration: 0.55, ease: "power2.out", stagger: 0.06, overwrite: true, clearProps: "transform" }),
      });

      q("[data-count]").forEach((el, i) => { const r = countUp(el as HTMLElement, 0.1 + Math.min(i, 8) * 0.05); if (r) restore.push(r); });

      q("svg").forEach((svg) => {
        const bars = svg.querySelectorAll("[data-bar]");
        const lines = svg.querySelectorAll("[data-line]");
        const arcs = svg.querySelectorAll("[data-arc]");
        if (!bars.length && !lines.length && !arcs.length) return;
        const tl = gsap.timeline({ paused: true });
        if (bars.length) tl.from(bars, { scaleY: 0, transformOrigin: "50% 100%", duration: 0.7, ease: "power3.out", stagger: { amount: 0.35 } }, 0);
        if (lines.length) tl.from(lines, { drawSVG: "0%", duration: 1.1, ease: "power2.inOut", stagger: 0.12 }, 0);
        // fromTo, not from: the arcs fade on hover with a CSS opacity transition, so the value GSAP would read
        // as the end state can be mid-transition (0). Clear the inline opacity after so hover dimming still works.
        if (arcs.length) tl.fromTo(arcs, { opacity: 0, scale: 0.85, rotation: -25, svgOrigin: "90 90" }, { opacity: 1, scale: 1, rotation: 0, svgOrigin: "90 90", duration: 0.6, ease: "back.out(1.6)", stagger: 0.08, clearProps: "opacity" }, 0);
        ScrollTrigger.create({ trigger: svg, start: "top 92%", once: true, onEnter: () => { tl.play(); } });
      });

      gsap.utils.toArray<HTMLElement>(q("[data-fill]")).forEach((el) => {
        gsap.from(el, { scaleX: 0, transformOrigin: rtl ? "100% 50%" : "0% 50%", duration: 0.8, ease: "power3.out", scrollTrigger: { trigger: el, start: "top 95%", once: true } });
      });

      return () => restore.forEach((r) => r());
    });
    // The page content can be taller once fonts and images settle.
    const id = window.setTimeout(() => ScrollTrigger.refresh(), 400);
    return () => { window.clearTimeout(id); mm.revert(); };
  }, { scope, dependencies: [pathname], revertOnUpdate: true });

  return <div ref={scope} className={className}>{children}</div>;
}
