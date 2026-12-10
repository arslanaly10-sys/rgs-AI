import type { Metadata, Viewport } from "next";
import "./globals.css";
import { getLang } from "@/lib/session";

export const metadata: Metadata = {
  title: "RGS Portal (demo)",
  description: "RGS client portal demo: scaffolds, workforce, progress, materials, AI and compliance.",
  appleWebApp: { capable: true, title: "RGS", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};
export const viewport: Viewport = { themeColor: "#0b3a5b" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
