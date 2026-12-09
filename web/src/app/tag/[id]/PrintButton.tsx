"use client";
export function PrintButton({ label = "Print tag", className = "mt-4" }: { label?: string; className?: string }) {
  return <button onClick={() => window.print()} className={`no-print ${className} rounded-md bg-brand px-4 py-2 text-sm font-medium text-white`}>{label}</button>;
}
