"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";

/** Site photo with a neutral fallback if the image is missing. Credits: /photo-credits. */
export function Photo({ src, alt, className, caption }: { src?: string | null; alt: string; className?: string; caption?: string }) {
  const [broken, setBroken] = useState(!src);
  const ref = useRef<HTMLImageElement>(null);
  // the image may fail before hydration, when onError is not yet attached
  useEffect(() => { const i = ref.current; if (i && i.complete && i.naturalWidth === 0) setBroken(true); }, []);
  return (
    <figure className={clsx("relative overflow-hidden bg-gradient-to-br from-slate-700 to-slate-900", className)}>
      {!broken && src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img ref={ref} src={src} alt={alt} loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
      )}
      {broken && <div className="grid h-full w-full place-items-center p-3 text-center text-xs text-white/60">{alt}</div>}
      {caption && <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pb-2 pt-6 text-xs text-white">{caption}</figcaption>}
    </figure>
  );
}
