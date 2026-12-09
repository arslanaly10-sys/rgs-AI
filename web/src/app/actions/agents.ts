"use server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { requireSession, visibleSiteIds, isClient } from "@/lib/session";
import { audit } from "@/lib/audit";
import { agentCanRun, recordAction, type UndoStep } from "@/lib/agents";
import { actOnDetections, type Detection, type PhotoOutcome } from "@/lib/photo-agent";
import { PHOTO_DEMOS } from "@/lib/photo-demos";
import { aiAvailable, askJson, aiErrorMessage, obj, arr, str, num } from "@/lib/ai";

export type InspectResult = { ok: boolean; message: string; photo?: string; live?: boolean; detections?: Detection[]; outcomes?: PhotoOutcome[] };

const KINDS = ["TAG", "SCAFFOLD", "INSULATION", "FIREPROOFING", "WATERPROOFING", "PPE", "DOCUMENT", "OK"];
const SEV = ["INFO", "MINOR", "MAJOR", "CRITICAL"];

const VISION_PROMPT = `You are the photo inspector for RGS, a Saudi contractor doing scaffolding, thermal insulation, fireproofing (PFP) and waterproofing at Aramco and industrial sites.
Look at the photo and list every finding. Kinds:
- TAG: an RGS asset tag; give tagNo in the form <SITE>-<PART>-<SC|INS|PFP|WPF>-<4 digits> if legible.
- SCAFFOLD: defects per Saudi Aramco GI 8.001 / EN 12811 (missing guardrails or toe boards, no base plates or sole boards, missing bracing, overloaded or incomplete platforms, wrong or missing scaffold tag colour).
- INSULATION: damaged or missing cladding, open laps facing up, missing bands, wet or crushed insulation, unsealed penetrations (CUI risk).
- FIREPROOFING: delamination, cracking, exposed steel, thin coats.
- WATERPROOFING: blisters, unsealed laps, upstands under 150 mm, ponding, punctures.
- PPE: missing helmet, glasses, gloves, harness at height, hi-vis.
- DOCUMENT: delivery notes, permits, inspection sheets — summarise the key numbers.
- OK: nothing wrong.
Severity INFO | MINOR | MAJOR | CRITICAL (CRITICAL = stop work now). Give a box [x, y, w, h] in 0..1 of the image for each, and a one-line suggestion. Never guess tag numbers you cannot read.`;

async function siteFor(siteId: string) {
  const s = await requireSession();
  if (!(await visibleSiteIds(s)).includes(siteId)) throw new Error("Not your site");
  return s;
}

/** Inspect a photo (a demo sample, or an upload) and let the agents act on what they find. */
export async function inspectPhoto(form: FormData): Promise<InspectResult> {
  const siteId = String(form.get("siteId") ?? "");
  const demoId = String(form.get("demo") ?? "");
  const s = await siteFor(siteId);
  if (s.tier === "RESTRICTED") return { ok: false, message: "Photos are not processed on restricted terminals. Use the camera-free ledger flows (portal, Ex reader, paper log)." };
  if (!(await agentCanRun("photo-inspector"))) return { ok: false, message: "The photo inspector is paused by its owner or by the global kill switch." };
  let detections: Detection[] = [];
  let photo = "";
  let live = false;
  const demo = PHOTO_DEMOS.find((d) => d.id === demoId);
  const file = form.get("photo");
  if (file instanceof File && file.size > 0) {
    if (file.size > 5_000_000 || !/^image\/(jpeg|png|webp)$/.test(file.type)) return { ok: false, message: "Send a JPEG, PNG or WebP under 5 MB." };
    photo = `upload:${file.name.slice(0, 60)}`;
    if (!aiAvailable()) {
      await recordAction({ agentId: "photo-inspector", siteId, trigger: "PHOTO", title: `Photo "${file.name.slice(0, 40)}" filed for manual review (live vision not configured)`, titleAr: `حُفظت الصورة "${file.name.slice(0, 40)}" للمراجعة اليدوية (الرؤية الحية غير مفعّلة)`, status: "ESCALATED" });
      return { ok: true, photo, live: false, detections: [], outcomes: [], message: "Live vision is switched off on this demo (no API key). The photo was filed and sent to QA for a manual look. Try one of the sample photos to see the full agent flow." };
    }
    try {
      const b64 = Buffer.from(await file.arrayBuffer()).toString("base64");
      const site = await prisma.site.findUniqueOrThrow({ where: { id: siteId }, include: { contract: { include: { client: true } } } });
      const r = await askJson<{ findings: Detection[] }>({
        system: VISION_PROMPT,
        content: [{ type: "image", source: { type: "base64", media_type: file.type as "image/jpeg", data: b64 } }, { type: "text", text: `Site ${site.code} for ${site.contract.client.name}. List the findings.` }],
        schema: obj({ findings: arr(obj({ kind: { type: "string", enum: KINDS }, label: str, severity: { type: "string", enum: SEV }, confidence: num, box: arr(num), tagNo: str, suggestion: str })) }),
        maxTokens: 2000,
      });
      detections = r.findings.map((f) => ({ ...f, tagNo: f.tagNo || undefined, box: f.box?.length === 4 ? (f.box as [number, number, number, number]) : undefined }));
      live = true;
    } catch (e) {
      return { ok: false, message: `Vision model unavailable: ${aiErrorMessage(e)}` };
    }
  } else if (demo) {
    detections = demo.detections;
    photo = demo.file;
  } else return { ok: false, message: "Pick a sample photo or upload one." };

  const outcomes = await actOnDetections({ siteId, detections, photo, who: s.user.name, userId: s.user.id, trigger: "PHOTO", live, restricted: false });
  await audit(s, "PHOTO_INSPECTED", "Photo", photo, { findings: detections.length, live }, { ai: true });
  revalidatePath("/agents");
  return { ok: true, photo, live, detections, outcomes, message: `${detections.length} finding(s), ${outcomes.filter((o) => o.actionId).length} action(s) taken automatically. Each can be undone for 24 h.` };
}

/** Reverse what an agent did, within 24 h. Sealed tag reads are never deleted — they are voided by a new read. */
export async function undoAgentAction(id: string) {
  const s = await requireSession();
  const a = await prisma.agentAction.findUniqueOrThrow({ where: { id }, include: { agent: true } });
  const sites = await visibleSiteIds(s);
  if (a.siteId && !sites.includes(a.siteId)) throw new Error("Not your site");
  if (isClient(s) && !["admin", "approver"].includes(s.user.clientRole ?? "")) throw new Error("Only client admins / approvers can undo");
  if (a.undoneAt || !a.undoUntil || a.undoUntil < new Date()) throw new Error("Undo window closed");
  for (const step of ((a.undo ?? []) as UndoStep[]).reverse()) {
    const m = prisma[step.model] as unknown as { delete: (x: object) => Promise<unknown>; update: (x: object) => Promise<unknown> };
    if (step.op === "delete") await m.delete({ where: { id: step.id } }).catch(() => null);
    else await m.update({ where: { id: step.id }, data: step.data ?? {} }).catch(() => null);
  }
  await prisma.agentAction.update({ where: { id }, data: { status: "UNDONE", undoneAt: new Date(), undoneBy: s.user.name } });
  await audit(s, "AGENT_ACTION_UNDONE", "AgentAction", id, { agent: a.agentId, title: a.title });
  revalidatePath("/agents");
  revalidatePath(`/agents/${a.agentId}`);
}

export async function toggleAgent(id: string) {
  const s = await requireSession();
  const a = await prisma.agent.findUniqueOrThrow({ where: { id } });
  if (isClient(s) || !(s.user.role === "ADMIN" || s.user.role === "RGS_MANAGER" || s.user.id === a.ownerId)) throw new Error("Only the agent's owner or a manager");
  await prisma.agent.update({ where: { id }, data: { enabled: !a.enabled } });
  await audit(s, a.enabled ? "AGENT_PAUSED" : "AGENT_RESUMED", "Agent", id);
  revalidatePath("/agents");
  revalidatePath(`/agents/${id}`);
}

/** The big red button: stops every agent at once. */
export async function toggleAllAgents() {
  const s = await requireSession();
  if (!(s.user.role === "ADMIN" || s.user.role === "RGS_MANAGER")) throw new Error("Managers only");
  const cur = (await prisma.setting.findUnique({ where: { key: "agents.paused" } }))?.value === "1";
  await prisma.setting.upsert({ where: { key: "agents.paused" }, update: { value: cur ? "0" : "1" }, create: { key: "agents.paused", value: cur ? "0" : "1" } });
  await audit(s, cur ? "ALL_AGENTS_RESUMED" : "ALL_AGENTS_PAUSED", "Setting", "agents.paused");
  revalidatePath("/agents");
}
