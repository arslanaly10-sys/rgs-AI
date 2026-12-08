import { requireSession } from "@/lib/session";
import { Shell } from "@/components/Shell";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  return <Shell s={s}>{children}</Shell>;
}
