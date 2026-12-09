export const STAGES = ["LEAD", "QUALIFY", "BID", "SUBMITTED", "NEGOTIATE", "WON", "LOST"];
export const STAGE_LABEL: Record<string, [string, string]> = {
  LEAD: ["Lead", "فرصة أولية"], QUALIFY: ["Qualifying", "تأهيل"], BID: ["Preparing bid", "إعداد العرض"], SUBMITTED: ["Submitted", "مقدّم"],
  NEGOTIATE: ["Negotiating", "تفاوض"], WON: ["Won", "فوز"], LOST: ["Lost", "خسارة"],
};
