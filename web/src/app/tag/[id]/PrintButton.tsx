"use client";
export function PrintButton() {
  return <button onClick={() => window.print()} className="no-print mt-4 rounded-md bg-[#0b3a5b] px-4 py-2 text-sm font-medium text-white">Print tag</button>;
}
