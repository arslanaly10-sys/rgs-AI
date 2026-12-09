"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

/**
 * Animated WebGL background for a dashboard's page header (React Bits backgrounds).
 * Kept quiet on purpose: low opacity, brand colours, and faded out under the title so
 * text contrast never depends on it. Each variant loads on its own, only in the browser;
 * without WebGL2 the band is simply plain. Reduced motion is handled by each component.
 */
export type Backdrop = "topography" | "radar" | "waves" | "dots";

const NAVY = "#0b3a5b";
const ORANGE = "#e8772e";

const Topography = dynamic(() => import("./bits/Topography"), { ssr: false });
const Radar = dynamic(() => import("./bits/Radar"), { ssr: false });
const Waves = dynamic(() => import("./bits/Waves"), { ssr: false });
const DotGrid = dynamic(() => import("./bits/DotGrid"), { ssr: false });

export function HeaderBackdrop({ kind }: { kind: Backdrop }) {
  const ref = useRef<HTMLDivElement>(null);
  // Waves and DotGrid have no off-screen pause of their own; pause them here.
  const [visible, setVisible] = useState(true);
  // The band fades in toward the end side, so the radar's centre follows the reading direction.
  const [rtl, setRtl] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setRtl(getComputedStyle(el).direction === "rtl");
    const io = new IntersectionObserver((e) => setVisible(e.some((x) => x.isIntersecting)));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-backdrop={kind}
      className="pointer-events-none absolute inset-0 print:hidden [mask-image:linear-gradient(to_right,transparent_0%,rgba(0,0,0,0.35)_35%,#000_75%)] rtl:[mask-image:linear-gradient(to_left,transparent_0%,rgba(0,0,0,0.35)_35%,#000_75%)]"
    >
      {kind === "topography" && (
        <Topography color={NAVY} lightMode opacity={0.55} lineCount={18} speed={0.35} mouseInteraction={false} dpr={1.5} />
      )}
      {kind === "radar" && (
        <Radar color={NAVY} lightMode opacity={0.75} speed={0.5} centerX={rtl ? 0.18 : 0.82} scale={1.4} targets={4} clutter={0.15} grain={0} mouseInteraction={false} dpr={1.5} />
      )}
      {kind === "waves" && (
        <Waves lineColor={NAVY} accentColor={ORANGE} lightMode opacity={0.3} rotation={90} spacing={16} amplitude={22} speed={0.4} mouseInteraction={false} paused={!visible} dpr={1.5} />
      )}
      {kind === "dots" && (
        <DotGrid baseColor="#c9d3de" activeColor={ORANGE} dotSize={3} gap={16} opacity={0.9} proximity={110} clickShock={false} paused={!visible} dpr={1.5} />
      )}
    </div>
  );
}
