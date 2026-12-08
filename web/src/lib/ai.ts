import Anthropic from "@anthropic-ai/sdk";
import type { Session } from "./session";

// All live AI in the demo goes through this one function.
//
// ROUTING LABEL: the proposal routes Restricted-tier / PII data to an on-prem local model and
// Commercial-tier data to a KSA-region cloud model. In this demo BOTH routes are served by the
// Claude API; the route is a label recorded on every AiAction so the governance story is visible.
export type Route = "LOCAL_MODEL" | "CLOUD_KSA";
export const routeFor = (s: Session, containsPII = false): Route => (s.tier === "RESTRICTED" || containsPII ? "LOCAL_MODEL" : "CLOUD_KSA");

export const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
export const aiAvailable = () => !!process.env.ANTHROPIC_API_KEY;

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

export class AiUnavailable extends Error {}

const GUARDRAILS = `You are the AI assistant inside the RGS (Resa Gulf Scaffolding) client portal demo.
Hard rules:
- You produce DRAFTS for a human to approve. Never state that something has been approved, signed or changed.
- You never decide scaffold tag colours (green/yellow/red); only a competent inspector does.
- Use only the data provided in the request. If the data does not support an answer, say so and give a low confidence.
- Be concise and factual. Use SAR for money.`;

type Content = Anthropic.Beta.BetaContentBlockParam[] | string;

/** One structured call. Returns the parsed JSON matching `schema`. */
export async function askJson<T>(opts: { system?: string; content: Content; schema: Record<string, unknown>; effort?: "low" | "medium" | "high"; maxTokens?: number }): Promise<T> {
  if (!aiAvailable()) throw new AiUnavailable("ANTHROPIC_API_KEY is not set — live AI is unavailable in this deployment.");
  const res = await getClient().beta.messages.create({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 8000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: `${GUARDRAILS}\n\n${opts.system ?? ""}`,
    output_config: { effort: opts.effort ?? "low", format: { type: "json_schema", schema: opts.schema } },
    messages: [{ role: "user", content: opts.content }],
  });
  if (res.stop_reason === "refusal") throw new Error("The model declined this request.");
  if (res.stop_reason === "max_tokens") throw new Error("The AI response was cut off; try a narrower request.");
  const text = res.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")?.text;
  if (!text) throw new Error("Empty AI response.");
  return JSON.parse(text) as T;
}

export function aiErrorMessage(e: unknown): string {
  if (e instanceof AiUnavailable) return e.message;
  if (e instanceof Anthropic.AuthenticationError) return "The Claude API key was rejected.";
  if (e instanceof Anthropic.RateLimitError) return "The Claude API is rate-limiting requests — try again in a minute.";
  if (e instanceof Anthropic.APIConnectionError) return "Could not reach the Claude API from this server.";
  if (e instanceof Anthropic.APIError) return `Claude API error ${e.status}: ${e.message}`;
  return e instanceof Error ? e.message : String(e);
}

// helper JSON-schema builders (structured outputs need additionalProperties:false + required)
export const obj = (props: Record<string, unknown>) => ({ type: "object", properties: props, required: Object.keys(props), additionalProperties: false });
export const arr = (items: unknown) => ({ type: "array", items });
export const str = { type: "string" };
export const num = { type: "number" };
export const bool = { type: "boolean" };
