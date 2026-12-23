// Left-hand navigation. Two workspaces share the same pages: the client workspace (what the client sees and
// signs) and the RGS operations workspace. Each item lists who may see it; pages enforce the same rules server-side.
export type NavLeaf = { href: string; en: string; ar: string; icon: string; roles?: string[]; hideClientRoles?: string[]; badge?: string };
export type NavGroup = { id: string; en: string; ar: string; items: NavLeaf[] };

const RGS_ALL = ["ADMIN", "RGS_MANAGER", "INSPECTOR", "SUPERVISOR", "HR", "STOREKEEPER"];
const RGS_MGMT = ["ADMIN", "RGS_MANAGER"];
const RGS_SITE = ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"];
const NO_OWNER = ["owner_viewer"]; // asset owners never see commercial terms between RGS and the EPC

export const CLIENT_NAV: NavGroup[] = [
  { id: "overview", en: "Overview", ar: "نظرة عامة", items: [
    { href: "/client", en: "Home", ar: "الرئيسية", icon: "home" },
    { href: "/command", en: "Command centre", ar: "مركز القيادة", icon: "radar" },
    { href: "/screen", en: "Control-room screen", ar: "شاشة غرفة التحكم", icon: "monitor" },
    { href: "/map", en: "Project map", ar: "خريطة المشاريع", icon: "map" },
    { href: "/activity", en: "What changed", ar: "ما الذي تغيّر", icon: "history", badge: "activity" },
    { href: "/insights", en: "Dashboards", ar: "لوحات المؤشرات", icon: "pie" },
  ] },
  { id: "agents", en: "AI agents", ar: "الوكلاء الأذكياء", items: [
    { href: "/agents", en: "Agents on my projects", ar: "الوكلاء على مشاريعي", icon: "bot" },
    { href: "/agents/photo", en: "Photo inspector", ar: "فاحص الصور", icon: "camera" },
    { href: "/channels", en: "WhatsApp, Teams and email", ar: "واتساب وتيمز والبريد", icon: "message" },
    { href: "/assistant", en: "Ask the assistant", ar: "اسأل المساعد", icon: "sparkles" },
  ] },
  { id: "projects", en: "Projects", ar: "المشاريع", items: [
    { href: "/projects", en: "Projects (360°)", ar: "المشاريع (360°)", icon: "folder" },
    { href: "/lifecycle", en: "Before, during, after", ar: "قبل، أثناء، بعد", icon: "route" },
    { href: "/progress", en: "Progress & reports", ar: "التقدم والتقارير", icon: "trend" },
    { href: "/owner", en: "As asset owner", ar: "بصفتنا مالك الأصل", icon: "building" },
    { href: "/trust", en: "Our link with RGS", ar: "علاقتنا مع RGS", icon: "handshake" },
  ] },
  { id: "deliver", en: "Plan & deliver", ar: "التخطيط والتنفيذ", items: [
    { href: "/milestones", en: "Commitments & milestones", ar: "الالتزامات والمراحل", icon: "flag" },
    { href: "/dependencies", en: "Dependencies (on us)", ar: "الاعتماديات (علينا)", icon: "link", badge: "deps" },
    { href: "/requests", en: "Requests & quotes", ar: "الطلبات وعروض الأسعار", icon: "inbox" },
    { href: "/instructions", en: "Instructions & changes", ar: "التعليمات والتغييرات", icon: "megaphone" },
    { href: "/signoffs", en: "My sign-offs", ar: "توقيعاتي", icon: "pen", badge: "signoffs" },
    { href: "/handover", en: "Handover & punch list", ar: "التسليم وقائمة الملاحظات", icon: "package-check" },
  ] },
  { id: "field", en: "Field & assets", ar: "الميدان والأصول", items: [
    { href: "/scaffolds", en: "Scaffold tags", ar: "بطاقات السقالات", icon: "layers" },
    { href: "/services", en: "Insulation, PFP, waterproofing", ar: "العزل، الحماية من الحريق، العزل المائي", icon: "wrench" },
    { href: "/tags", en: "Asset tags (RFID, barcode, QR)", ar: "بطاقات الأصول (RFID، باركود، QR)", icon: "tag" },
    { href: "/scan", en: "Scan a tag", ar: "مسح بطاقة", icon: "scan" },
    { href: "/inspections", en: "Inspections & tests", ar: "الفحوصات والاختبارات", icon: "clipboard" },
    { href: "/equipment", en: "Access equipment & rental meter", ar: "معدات الوصول وعداد الإيجار", icon: "truck" },
    { href: "/warroom", en: "Turnaround war room", ar: "غرفة عمليات الإيقاف", icon: "siren" },
    { href: "/cui", en: "Corrosion under insulation", ar: "التآكل تحت العزل", icon: "droplets" },
  ] },
  { id: "restricted", en: "Restricted sites", ar: "المواقع المقيدة", items: [
    { href: "/access", en: "Gate access & muster", ar: "الدخول والتجمع", icon: "scanline" },
    { href: "/ledger", en: "Restricted-site ledger", ar: "سجل المواقع المقيدة", icon: "lock" },
    { href: "/permits", en: "Work permits", ar: "تصاريح العمل", icon: "filecheck" },
    { href: "/workforce", en: "Crew & competence", ar: "الطاقم والكفاءة", icon: "hardhat" },
  ] },
  { id: "quality", en: "Quality & safety", ar: "الجودة والسلامة", items: [
    { href: "/hse", en: "HSE", ar: "السلامة والصحة والبيئة", icon: "shieldplus" },
    { href: "/findings", en: "Findings & NCRs", ar: "الملاحظات وعدم المطابقة", icon: "alert", badge: "findings" },
    { href: "/corrective", en: "Corrective actions", ar: "الإجراءات التصحيحية", icon: "check-circle" },
    { href: "/checklists", en: "Checklist templates", ar: "قوالب الفحص", icon: "list" },
  ] },
  { id: "documents", en: "Documents", ar: "المستندات", items: [
    { href: "/documents", en: "Document register", ar: "سجل المستندات", icon: "files" },
    { href: "/evidence", en: "Photos & videos", ar: "الصور والفيديو", icon: "camera" },
    { href: "/docreview", en: "Documents to review", ar: "مستندات للمراجعة", icon: "eye", badge: "docreview" },
  ] },
  { id: "commercial", en: "Commercial", ar: "التجاري", items: [
    { href: "/commercial", en: "Contract & progress claims", ar: "العقد والمستخلصات", icon: "receipt", hideClientRoles: NO_OWNER },
    { href: "/billing", en: "Invoices & billing", ar: "الفواتير", icon: "banknote", hideClientRoles: NO_OWNER },
    { href: "/statement", en: "Statement of account", ar: "كشف الحساب", icon: "scroll", hideClientRoles: NO_OWNER },
  ] },
  { id: "support", en: "Support & people", ar: "الدعم والأشخاص", items: [
    { href: "/support", en: "Support tickets", ar: "تذاكر الدعم", icon: "lifebuoy" },
    { href: "/contacts", en: "Contact directory", ar: "دليل جهات الاتصال", icon: "phone" },
    { href: "/people", en: "People & access", ar: "الأشخاص والصلاحيات", icon: "users", roles: ["CLIENT_ADMIN"] },
    { href: "/security", en: "Sign-in and security", ar: "الدخول والأمان", icon: "lockkey", roles: ["CLIENT_ADMIN"] },
    { href: "/account", en: "My sign-in", ar: "دخولي", icon: "key" },
    { href: "/help", en: "Help centre", ar: "مركز المساعدة", icon: "help" },
    { href: "/standards", en: "Standards we meet", ar: "المعايير المطبقة", icon: "standards" },
    { href: "/audit", en: "Audit trail", ar: "سجل التدقيق", icon: "fileclock" },
    { href: "/alerts", en: "Notifications", ar: "الإشعارات", icon: "bell", badge: "alerts" },
  ] },
];

export const RGS_NAV: NavGroup[] = [
  { id: "overview", en: "Overview", ar: "نظرة عامة", items: [
    { href: "/", en: "Today", ar: "اليوم", icon: "home" },
    { href: "/command", en: "Command centre", ar: "مركز القيادة", icon: "radar" },
    { href: "/screen", en: "Control-room screen", ar: "شاشة غرفة التحكم", icon: "monitor" },
    { href: "/map", en: "Project map", ar: "خريطة المشاريع", icon: "map" },
    { href: "/activity", en: "What changed", ar: "ما الذي تغيّر", icon: "history" },
    { href: "/insights", en: "Dashboards", ar: "لوحات المؤشرات", icon: "pie", roles: [...RGS_MGMT, "SUPERVISOR"] },
    { href: "/targets", en: "Targets", ar: "الأهداف", icon: "target", roles: [...RGS_MGMT, "SUPERVISOR"] },
    { href: "/value", en: "Board value case", ar: "دراسة القيمة لمجلس الإدارة", icon: "trophy", roles: RGS_MGMT },
  ] },
  { id: "agents", en: "AI agents", ar: "الوكلاء الأذكياء", items: [
    { href: "/agents", en: "Agent oversight", ar: "الإشراف على الوكلاء", icon: "bot" },
    { href: "/agents/photo", en: "Photo inspector", ar: "فاحص الصور", icon: "camera" },
    { href: "/channels", en: "WhatsApp, Teams and email", ar: "واتساب وتيمز والبريد", icon: "message" },
    { href: "/assistant", en: "AI assistant", ar: "المساعد الذكي", icon: "sparkles" },
  ] },
  { id: "projects", en: "Projects & clients", ar: "المشاريع والعملاء", items: [
    { href: "/projects", en: "Projects (360°)", ar: "المشاريع (360°)", icon: "folder" },
    { href: "/lifecycle", en: "Mobilise → close-out", ar: "التجهيز ← الإغلاق", icon: "route" },
    { href: "/progress", en: "Progress & reports", ar: "التقدم والتقارير", icon: "trend", roles: [...RGS_MGMT, "SUPERVISOR"] },
    { href: "/progress/timesheets", en: "Timesheets", ar: "سجلات الدوام", icon: "fileclock", roles: [...RGS_MGMT, "SUPERVISOR", "HR"] },
    { href: "/trust", en: "Clients & trust levels", ar: "العملاء ومستويات الثقة", icon: "handshake", roles: RGS_MGMT },
    { href: "/requests", en: "Requests & quotes", ar: "الطلبات وعروض الأسعار", icon: "inbox" },
    { href: "/intake", en: "Intake & triage", ar: "الاستقبال والفرز", icon: "triage", roles: [...RGS_MGMT, "SUPERVISOR"] },
    { href: "/crm", en: "Tenders & pipeline", ar: "المناقصات وخط الفرص", icon: "target", roles: RGS_MGMT },
    { href: "/estimates", en: "Estimates and quotes", ar: "التقديرات وعروض الأسعار", icon: "calculator", roles: RGS_MGMT },
  ] },
  { id: "deliver", en: "Plan & deliver", ar: "التخطيط والتنفيذ", items: [
    { href: "/milestones", en: "Commitments & milestones", ar: "الالتزامات والمراحل", icon: "flag" },
    { href: "/dependencies", en: "Dependencies (on client)", ar: "الاعتماديات (على العميل)", icon: "link" },
    { href: "/instructions", en: "Instructions & changes", ar: "التعليمات والتغييرات", icon: "megaphone" },
    { href: "/signoffs", en: "Client sign-offs", ar: "توقيعات العميل", icon: "pen" },
    { href: "/handover", en: "Handover & punch list", ar: "التسليم وقائمة الملاحظات", icon: "package-check" },
  ] },
  { id: "field", en: "Field & assets", ar: "الميدان والأصول", items: [
    { href: "/scaffolds", en: "Scaffold tags", ar: "بطاقات السقالات", icon: "layers" },
    { href: "/designs", en: "Scaffold design register", ar: "سجل تصاميم السقالات", icon: "ruler", roles: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "INSPECTOR"] },
    { href: "/services", en: "Insulation, PFP, waterproofing", ar: "العزل، الحماية من الحريق، العزل المائي", icon: "wrench" },
    { href: "/tags", en: "Asset tags", ar: "بطاقات الأصول", icon: "tag" },
    { href: "/scan", en: "Scan a tag", ar: "مسح بطاقة", icon: "scan" },
    { href: "/inspections", en: "Inspections & tests", ar: "الفحوصات والاختبارات", icon: "clipboard" },
    { href: "/equipment", en: "Access equipment & rental", ar: "معدات الوصول والإيجار", icon: "truck", roles: [...RGS_SITE, "STOREKEEPER"] },
    { href: "/warroom", en: "Turnaround war room", ar: "غرفة عمليات الإيقاف", icon: "siren" },
    { href: "/cui", en: "Corrosion under insulation", ar: "التآكل تحت العزل", icon: "droplets" },
    { href: "/materials", en: "Materials & yard", ar: "المواد والساحة", icon: "package", roles: ["ADMIN", "RGS_MANAGER", "STOREKEEPER", "SUPERVISOR"] },
    { href: "/utilisation", en: "Material utilisation", ar: "استغلال المواد", icon: "gauge", roles: ["ADMIN", "RGS_MANAGER", "STOREKEEPER", "SUPERVISOR"] },
    { href: "/transport", en: "Transport and delivery notes", ar: "النقل وإشعارات التسليم", icon: "lorry", roles: ["ADMIN", "RGS_MANAGER", "STOREKEEPER", "SUPERVISOR"] },
    { href: "/purchasing", en: "Purchasing", ar: "المشتريات", icon: "cart", roles: ["ADMIN", "RGS_MANAGER", "STOREKEEPER", "SUPERVISOR"] },
  ] },
  { id: "restricted", en: "Restricted sites", ar: "المواقع المقيدة", items: [
    { href: "/access", en: "Gate access & muster", ar: "الدخول والتجمع", icon: "scanline", roles: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR"] },
    { href: "/ledger", en: "Restricted-site ledger", ar: "سجل المواقع المقيدة", icon: "lock", roles: RGS_SITE },
    { href: "/permits", en: "Work permits", ar: "تصاريح العمل", icon: "filecheck", roles: RGS_SITE },
  ] },
  { id: "people", en: "Workforce", ar: "القوى العاملة", items: [
    { href: "/workforce", en: "Workforce & certificates", ar: "العمال والشهادات", icon: "hardhat", roles: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR", "INSPECTOR"] },
    { href: "/workforce/training", en: "Training, renewals, Saudization", ar: "التدريب والتجديد والتوطين", icon: "grad", roles: ["ADMIN", "RGS_MANAGER", "HR"] },
    { href: "/manpower", en: "Manpower plan, 4 weeks", ar: "خطة القوى العاملة، 4 أسابيع", icon: "calendarrange", roles: ["ADMIN", "RGS_MANAGER", "SUPERVISOR", "HR"] },
    { href: "/subcontractors", en: "Subcontractors", ar: "مقاولو الباطن", icon: "handshake", roles: RGS_MGMT },
    { href: "/optimizer", en: "Crew optimiser (pilot)", ar: "محسّن الطواقم (تجريبي)", icon: "atom", roles: [...RGS_MGMT, "SUPERVISOR"] },
  ] },
  { id: "quality", en: "Quality & safety", ar: "الجودة والسلامة", items: [
    { href: "/hse", en: "HSE", ar: "السلامة والصحة والبيئة", icon: "shieldplus" },
    { href: "/findings", en: "Findings & NCRs", ar: "الملاحظات وعدم المطابقة", icon: "alert" },
    { href: "/corrective", en: "Corrective actions", ar: "الإجراءات التصحيحية", icon: "check-circle" },
    { href: "/checklists", en: "Checklist templates", ar: "قوالب الفحص", icon: "list" },
  ] },
  { id: "documents", en: "Documents", ar: "المستندات", items: [
    { href: "/documents", en: "Document control", ar: "ضبط المستندات", icon: "files" },
    { href: "/evidence", en: "Photos & videos", ar: "الصور والفيديو", icon: "camera" },
    { href: "/docreview", en: "Client reviews", ar: "مراجعات العميل", icon: "eye" },
  ] },
  { id: "commercial", en: "Commercial", ar: "التجاري", items: [
    { href: "/profit", en: "Profit & cash", ar: "الربح والنقد", icon: "trend", roles: RGS_MGMT },
    { href: "/commercial", en: "Contracts & valuations", ar: "العقود والمستخلصات", icon: "receipt", roles: RGS_MGMT },
    { href: "/billing", en: "Invoices & ZATCA", ar: "الفواتير وزاتكا", icon: "banknote", roles: RGS_MGMT },
    { href: "/statement", en: "Statements of account", ar: "كشوف الحساب", icon: "scroll", roles: RGS_MGMT },
  ] },
  { id: "admin", en: "Platform", ar: "المنصة", items: [
    { href: "/support", en: "Support desk", ar: "مكتب الدعم", icon: "lifebuoy" },
    { href: "/contacts", en: "Contact directory", ar: "دليل جهات الاتصال", icon: "phone" },
    { href: "/integrations", en: "Integrations & AI agents", ar: "التكاملات ووكلاء الذكاء", icon: "plug", roles: RGS_MGMT },
    { href: "/alerts", en: "Alerts", ar: "التنبيهات", icon: "bell", badge: "alerts" },
    { href: "/audit", en: "Audit trail", ar: "سجل التدقيق", icon: "fileclock" },
    { href: "/standards", en: "Standards map", ar: "خريطة المعايير", icon: "standards" },
    { href: "/compliance", en: "Compliance (NCA, PDPL)", ar: "الامتثال (الأمن السيبراني، حماية البيانات)", icon: "shieldcheck", roles: ["ADMIN", "RGS_MANAGER", "HR"] },
    { href: "/security", en: "Sign-in and security", ar: "الدخول والأمان", icon: "lockkey", roles: ["ADMIN"] },
    { href: "/admin", en: "Admin", ar: "الإدارة", icon: "settings", roles: RGS_MGMT },
    { href: "/account", en: "My sign-in", ar: "دخولي", icon: "key" },
    { href: "/help", en: "Help centre", ar: "مركز المساعدة", icon: "help" },
  ] },
];

export function navFor(role: string, clientRole: string | null, client: boolean): NavGroup[] {
  const src = client ? CLIENT_NAV : RGS_NAV;
  return src
    .map((g) => ({ ...g, items: g.items.filter((i) => (!i.roles || i.roles.includes(role)) && !(client && clientRole && i.hideClientRoles?.includes(clientRole))) }))
    .filter((g) => g.items.length > 0);
}
export { RGS_ALL };
