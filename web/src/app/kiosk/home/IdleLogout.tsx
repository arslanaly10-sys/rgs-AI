"use client";
import { useEffect, useState } from "react";
import { logout } from "@/app/actions/auth";

export function IdleLogout({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const reset = () => setLeft(seconds);
    const evs = ["pointerdown", "keydown", "scroll"];
    evs.forEach((e) => window.addEventListener(e, reset));
    const id = setInterval(() => setLeft((l) => l - 1), 1000);
    return () => { clearInterval(id); evs.forEach((e) => window.removeEventListener(e, reset)); };
  }, [seconds]);
  useEffect(() => { if (left <= 0) void logout(); }, [left]);
  return <div className="fixed bottom-3 start-3 rounded bg-white/10 px-2 py-1 text-[11px] text-white/60">Auto sign-out in {left}s</div>;
}
