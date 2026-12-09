"use client";
// Motion for the login hero (components/Hero.tsx). Marks it reads:
//   data-hero="eyebrow" | "lead" | "cta" | "stat"   fade + rise, in that order
//   data-split                                        headline: words rise out of a mask (SplitText, words only so Arabic keeps its joins)
//   data-hero-photo / data-hero-img                   photo frame wipes open, the image settles from a slight zoom
//   data-depth="n" > data-float                       floating cards: pop in, bob gently, and follow the pointer by depth n
//   data-hero-count                                   numbers count up to their real value
//   data-ring                                         compliance ring draws to its value
// Reduced motion: nothing moves; everything is already in its final state.
import { useRef, type ReactNode } from "react";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";
import { DrawSVGPlugin } from "gsap/DrawSVGPlugin";
import { useGSAP } from "@gsap/react";
import { countUp } from "@/components/Motion";

gsap.registerPlugin(useGSAP, SplitText, DrawSVGPlugin);

export function HeroFx({ children, className }: { children: ReactNode; className?: string }) {
  const scope = useRef<HTMLElement>(null);

  useGSAP(() => {
    const root = scope.current;
    if (!root) return;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      const q = gsap.utils.selector(root);
      const restore: (() => void)[] = [];
      const tl = gsap.timeline({ defaults: { ease: "power3.out" } });

      tl.from(q('[data-hero="eyebrow"]'), { opacity: 0, y: 12, duration: 0.5 });
      const head = q("[data-split]")[0];
      if (head) {
        const split = SplitText.create(head, { type: "words", mask: "words" });
        tl.from(split.words, { yPercent: 115, duration: 0.9, stagger: 0.07, ease: "power4.out" }, "-=0.25");
      }
      tl.from(q('[data-hero="lead"]'), { opacity: 0, y: 16, duration: 0.6 }, "-=0.55")
        .from(q('[data-hero="cta"]'), { opacity: 0, y: 16, duration: 0.5, stagger: 0.08 }, "-=0.4")
        .from(q('[data-hero="stat"]'), { opacity: 0, y: 14, duration: 0.5, stagger: 0.07 }, "-=0.3");

      // Photo: the frame wipes up, the picture eases out of a zoom.
      tl.fromTo(q("[data-hero-photo]"), { clipPath: "inset(100% 0% 0% 0% round 1rem)" }, { clipPath: "inset(0% 0% 0% 0% round 1rem)", duration: 1.1, ease: "power4.inOut" }, 0.15)
        .from(q("[data-hero-img]"), { scale: 1.18, duration: 1.6, ease: "power2.out" }, 0.15);

      // Product cards pop in over the photo, then keep a slow bob.
      const floats = q("[data-float]");
      tl.from(floats, { opacity: 0, y: 28, scale: 0.92, duration: 0.7, stagger: 0.12, ease: "back.out(1.7)" }, 0.9);
      tl.from(q("[data-ring]"), { drawSVG: "0%", duration: 1.2, ease: "power2.inOut" }, 1.1);
      tl.add(() => {
        floats.forEach((el, i) => gsap.to(el, { y: i % 2 ? 7 : -7, duration: 2.6 + i * 0.4, ease: "sine.inOut", yoyo: true, repeat: -1 }));
      });

      q("[data-hero-count]").forEach((el, i) => { const r = countUp(el as HTMLElement, 0.9 + i * 0.08); if (r) restore.push(r); });

      // Pointer parallax: each card layer follows the pointer by its depth.
      const layers = q("[data-depth]").map((el) => {
        const d = Number((el as HTMLElement).dataset.depth) || 1;
        return { d, x: gsap.quickTo(el, "x", { duration: 0.8, ease: "power3" }), y: gsap.quickTo(el, "y", { duration: 0.8, ease: "power3" }) };
      });
      const move = (e: PointerEvent) => {
        if (e.pointerType !== "mouse") return;
        const r = root.getBoundingClientRect();
        const nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;
        layers.forEach((l) => { l.x(nx * 14 * l.d); l.y(ny * 10 * l.d); });
      };
      const leave = () => layers.forEach((l) => { l.x(0); l.y(0); });
      root.addEventListener("pointermove", move);
      root.addEventListener("pointerleave", leave);
      return () => { root.removeEventListener("pointermove", move); root.removeEventListener("pointerleave", leave); restore.forEach((r) => r()); };
    });
    return () => mm.revert();
  }, { scope });

  return <section ref={scope} className={className}>{children}</section>;
}
