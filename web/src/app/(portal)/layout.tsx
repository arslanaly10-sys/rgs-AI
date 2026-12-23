import { requireSession } from "@/lib/session";
import { Shell } from "@/components/Shell";
import { ConnectionBar } from "@/components/ConnectionBar";
import { ScrollTopOnEnter } from "@/components/ShellClient";

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const s = await requireSession();
  return <Shell s={s}><ScrollTopOnEnter /><ConnectionBar userId={s.user.id} ar={s.lang === "ar"} />{children}</Shell>;
}
