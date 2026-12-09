import type { Metadata } from "next";
import "./globals.css";
import { getLang } from "@/lib/session";

export const metadata: Metadata = {
  title: "RGS Portal (demo)",
  description: "RGS client portal demo: scaffolds, workforce, progress, materials, AI and compliance.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
