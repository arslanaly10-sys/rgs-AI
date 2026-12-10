"use client";
import { useEffect } from "react";
import { forgetPages } from "@/lib/offline-client";

/** On the sign-in page: drop the previous user's saved pages so the next person on this phone cannot open them. */
export function ForgetPages() {
  useEffect(() => { forgetPages().catch(() => {}); }, []);
  return null;
}
