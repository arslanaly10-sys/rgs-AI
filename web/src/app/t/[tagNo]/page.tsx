import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/session";

// QR tags encode rgs-portal://t/<TAG>. Resolves to the live record (sign-in required).
export default async function ResolveTag({ params }: { params: Promise<{ tagNo: string }> }) {
  const { tagNo } = await params;
  if (!(await getSession())) redirect("/login");
  const sc = await prisma.scaffold.findUnique({ where: { tagNo: decodeURIComponent(tagNo).toUpperCase() } });
  if (!sc) notFound();
  redirect(`/scaffolds/${sc.id}`);
}
