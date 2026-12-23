import { existsSync } from "node:fs";
import path from "node:path";
import type { Detection } from "./photo-agent";

/** Sample photos for the demo. Detections are scripted so the demo works without an API key; with a key, any upload is analysed live. */
export type PhotoDemo = { id: string; file: string; title: string; titleAr: string; site: string; credit?: string; detections: Detection[] };

export const PHOTO_DEMOS: PhotoDemo[] = [
  { id: "tag", file: "/img/photos/tag-on-cladding.jpg", title: "Tag on insulation cladding", titleAr: "بطاقة على غلاف العزل", site: "abq",
    detections: [{ kind: "TAG", label: "RGS asset tag ABQ-P3-INS-0001 (QR + Code 128 + printed number agree)", severity: "INFO", confidence: 0.99, box: [0.21, 0.12, 0.62, 0.58], tagNo: "ABQ-P3-INS-0001" }] },
  { id: "delivery", file: "/img/photos/delivery-note.jpg", title: "Delivery note at the laydown", titleAr: "إشعار تسليم في منطقة التخزين", site: "jub",
    detections: [{ kind: "DOCUMENT", label: "Delivery note DN-44871: 120 tubes, 400 couplers, 90 boards, 64 m² mineral wool, 58 m² cladding, 50 RFID tags (received S. Al-Ghamdi 07:40)", severity: "INFO", confidence: 0.94, box: [0.13, 0.05, 0.72, 0.9], suggestion: "Book into JUB-U12 laydown stock; match to PO 4500912233." }] },
  { id: "scaffold", file: "/img/photos/scaffold-improvised.jpg", title: "Scaffold at height", titleAr: "سقالة على ارتفاع", site: "jub",
    detections: [
      { kind: "SCAFFOLD", label: "Working platform without double guardrail and toe board", severity: "CRITICAL", confidence: 0.91, box: [0.25, 0.08, 0.5, 0.3], tagNo: "JUB-U12-SC-0002", suggestion: "Stop work on the lift, fit guardrails at 1.0 m and 0.5 m and a 150 mm toe board, re-inspect before re-tagging (GI 8.001)." },
      { kind: "SCAFFOLD", label: "Standards on loose packing: no base plates or sole boards", severity: "MAJOR", confidence: 0.84, box: [0.2, 0.75, 0.6, 0.22], suggestion: "Fit base plates on timber sole boards on firm ground." },
      { kind: "PPE", label: "Person at height without visible harness lanyard clipped", severity: "MAJOR", confidence: 0.72, box: [0.45, 0.2, 0.15, 0.3], suggestion: "100 % tie-off above 1.8 m." },
    ] },
  { id: "pfp", file: "/img/photos/pfp-damaged.jpg", title: "Fireproofing on steel", titleAr: "الحماية من الحريق على الحديد", site: "dmp",
    detections: [
      { kind: "FIREPROOFING", label: "Spray fireproofing delaminated: bare steel exposed at flange", severity: "MAJOR", confidence: 0.89, box: [0.3, 0.25, 0.4, 0.45], tagNo: "DMP-B4-PFP-0001", suggestion: "Remove loose material to sound edge, prime, re-apply to specified thickness, DFT check and client witness." },
      { kind: "FIREPROOFING", label: "Hairline cracking in the coating on the web", severity: "MINOR", confidence: 0.7, box: [0.05, 0.55, 0.3, 0.3], suggestion: "Seal cracks with top coat." },
    ] },
  { id: "membrane", file: "/img/photos/wpf-flat.jpg", title: "Roof membrane at the parapet", titleAr: "غشاء السطح عند الجدار", site: "khb", credit: "KVDP, public domain",
    detections: [
      { kind: "WATERPROOFING", label: "Membrane upstand at parapet looks under 150 mm with an open lap at the corner", severity: "MINOR", confidence: 0.79, box: [0.08, 0.3, 0.62, 0.22], tagNo: "KHB-T1-WPF-0001", suggestion: "Turn up to 150 mm and seal with PU flashing; flood test 48 h before handover." },
      { kind: "WATERPROOFING", label: "Ponding marks on the field membrane near the drain", severity: "MINOR", confidence: 0.64, box: [0.05, 0.62, 0.55, 0.35], suggestion: "Check falls to outlet; add tapered insulation if ponding stays > 48 h." },
    ] },
  { id: "insulation", file: "/img/photos/ins-pipes.jpg", title: "Insulated pipework", titleAr: "أنابيب معزولة", site: "ngh",
    detections: [
      { kind: "INSULATION", label: "Cladding lap facing upward: water can enter (CUI risk)", severity: "MAJOR", confidence: 0.78, box: [0.35, 0.3, 0.3, 0.3], tagNo: "NGH-GOSP2-INS-0001", suggestion: "Re-lap cladding shingle-fashion (upper over lower) and seal; CUI monitor watching moisture." },
      { kind: "INSULATION", label: "Missing band at 300 mm spacing", severity: "MINOR", confidence: 0.66, box: [0.6, 0.45, 0.2, 0.25] },
    ] },
  { id: "ppe", file: "/img/photos/ppe.jpg", title: "Mobile tower at a wall", titleAr: "برج متحرك عند جدار", site: "abq", credit: "brian lee, CC BY-SA 2.0",
    detections: [
      { kind: "SCAFFOLD", label: "Person on mobile tower platform with no guardrails or toe boards", severity: "CRITICAL", confidence: 0.86, box: [0.66, 0.0, 0.3, 0.45], suggestion: "Get down, fit guardrails and toe boards, lock castors and fit outriggers; tower must be inspected and tagged before use." },
      { kind: "PPE", label: "Ground worker: helmet and hi-vis worn: no gloves while handling the board", severity: "MINOR", confidence: 0.7, box: [0.12, 0.3, 0.42, 0.7], suggestion: "Gloves for manual handling." },
    ] },
  { id: "reactor", file: "/img/site-petrochem.jpg", title: "Reactor wrapped in scaffold", titleAr: "مفاعل محاط بالسقالات", site: "jub", credit: "CEphoto, Uwe Aranas, CC BY-SA 3.0",
    detections: [
      { kind: "TAG", label: "Green scaffold tag JUB-U12-SC-0001 read at the access ladder: valid, inspected this week", severity: "INFO", confidence: 0.93, box: [0.4, 0.62, 0.12, 0.12], tagNo: "JUB-U12-SC-0001" },
      { kind: "SCAFFOLD", label: "Sheeting on the upper lifts raises wind load: check ties against the design", severity: "MAJOR", confidence: 0.77, box: [0.2, 0.05, 0.6, 0.3], suggestion: "Confirm tie pattern with the scaffold design before the next wind stand-down." },
      { kind: "SCAFFOLD", label: "Boards overhanging the transom by more than 150 mm on one lift", severity: "MINOR", confidence: 0.68, box: [0.55, 0.4, 0.25, 0.15], suggestion: "Re-board to keep overhang within 50 to 150 mm." },
    ] },
  { id: "offshore", file: "/img/site-offshore.jpg", title: "Offshore platform access", titleAr: "الوصول إلى منصة بحرية", site: "saf", credit: "W. Bulach, CC BY-SA 4.0",
    detections: [
      { kind: "SCAFFOLD", label: "Hanging scaffold under the deck: no tag visible from the boat landing", severity: "MAJOR", confidence: 0.74, box: [0.3, 0.45, 0.35, 0.2], suggestion: "Tag at every access point; inspect before the crew boat transfer." },
      { kind: "INSULATION", label: "Corrosion staining under insulated riser: possible CUI", severity: "MAJOR", confidence: 0.69, box: [0.62, 0.3, 0.15, 0.45], tagNo: "SAF-OP7-INS-0001", suggestion: "Strip a window and inspect the steel." },
    ] },
  { id: "offshore-scaffold", file: "/img/scaffold-offshore.jpg", title: "Scaffold on the platform legs", titleAr: "سقالة على أرجل المنصة", site: "saf", credit: "W. Bulach, CC BY-SA 4.0",
    detections: [
      { kind: "SCAFFOLD", label: "Splash zone scaffold: tubes show salt corrosion, check couplers", severity: "MINOR", confidence: 0.71, box: [0.15, 0.5, 0.5, 0.3], suggestion: "Swap corroded fittings at the next weekly inspection." },
      { kind: "PPE", label: "Work over water: life jackets and a standby boat needed", severity: "MAJOR", confidence: 0.8, box: [0.4, 0.2, 0.3, 0.3], suggestion: "Confirm rescue boat on station before work starts." },
    ] },
];

/** Only offer photos that are actually present in /public. */
export const availableDemos = () => PHOTO_DEMOS.filter((p) => existsSync(path.join(process.cwd(), "public", p.file)));
