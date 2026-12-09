import { Camera, Clock, DoorOpen, Eye, FileText, Link2, Mail, MessageCircle, Monitor, Plug, Radio, Users, type LucideIcon } from "lucide-react";

/**
 * Icons for agent triggers, message channels and ledger sources. These replaced emoji, which
 * render differently on every device and read as generated (Hallmark floor rule 11).
 * Each icon is decorative: the text beside it always names the thing.
 */
const ICONS: Record<string, LucideIcon> = {
  // agent triggers and channels
  PHOTO: Camera, WHATSAPP: MessageCircle, TEAMS: Users, EMAIL: Mail, SCHEDULE: Clock,
  GATE: DoorOpen, SENSOR: Radio, PORTAL: Monitor, ERP: Link2,
  // restricted-zone ledger sources
  GATE_PORTAL: DoorOpen, EX_READER: Plug, PAPER_LOG: FileText, VISUAL: Eye,
};

export function KindIcon({ kind, className = "h-3.5 w-3.5" }: { kind: string; className?: string }) {
  const I = ICONS[kind];
  return I ? <I className={`inline-block shrink-0 align-[-2px] ${className}`} aria-hidden /> : null;
}
