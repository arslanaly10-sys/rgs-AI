import { prisma } from "@/lib/db";
import { getLang } from "@/lib/session";
import { KioskLogin } from "./KioskLogin";

export default async function Kiosk() {
  const lang = await getLang();
  const devices = await prisma.device.findMany({ where: { kind: { in: ["TERMINAL", "ZONE1_TABLET", "LAPTOP"] }, NOT: { id: "LAP-OFF-14" } }, include: { site: true }, orderBy: { id: "asc" } });
  return <KioskLogin lang={lang} devices={devices.map((d) => ({ id: d.id, name: d.name, registered: d.registered }))} />;
}
