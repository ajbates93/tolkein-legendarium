// POST /api/ask { question, token } -> { intent, a, b }
// Turns a visitor's question into a structured intent with Claude Haiku 5.5. The page resolves the names and runs
// the relationship finder itself; the model never works out a relationship. Order matters for cost: the kill
// switch, input checks, per-IP rate limit and Turnstile all run before the model is called, so a blocked request costs nothing.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

const MAX_QUESTION = 200;
const MODEL = "claude-haiku-5-5";

const Intent = z.object({
  intent: z.enum(["relate", "find", "unknown"]),
  a: z.string().nullable(),
  b: z.string().nullable(),
});
type Intent = z.infer<typeof Intent>;
const UNKNOWN: Intent = { intent: "unknown", a: null, b: null };

const SYSTEM = `You read questions typed into the search box of a family tree of the people in J.R.R. Tolkien's legendarium, and classify them.

Return one of three intents:
- "relate": the question asks how two people are related, connected or kin, or whether they are family. Put the two people in a and b, in the order the question names them.
- "find": the question asks to show, find, locate or tell about one person. Put that person in a and leave b null.
- "unknown": anything else, including questions about events, places or things, questions naming more than two people, and requests unrelated to the tree. Leave a and b null.

Copy each name exactly as the visitor wrote it, including any spelling mistakes, accents or numbers such as "II". Do not correct, expand or translate names, and do not add titles. If the visitor uses a well-known epithet or alternative name instead of a name (for example "the Witch-king" or "Strider"), copy that. Never answer the question itself.`;

interface Body { question?: unknown; token?: unknown }
interface RateLimiter { limit(options: { key: string }): Promise<{ success: boolean }> }

async function verifyTurnstile(secret: string, token: string, ip: string | undefined): Promise<boolean> {
  const form = new FormData();
  form.append("secret", secret);
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
  if (!res.ok) return false;
  const out = (await res.json()) as { success?: boolean };
  return out.success === true;
}

export default defineEventHandler(async (event): Promise<Intent> => {
  const config = useRuntimeConfig(event);
  // Kill switch: with the flag off the route does not exist.
  if (String(config.public.searchEnabled) !== "true") throw createError({ statusCode: 404, statusMessage: "Not Found" });

  const body = (await readBody<Body>(event).catch(() => null)) ?? {};
  const question = typeof body.question === "string" ? body.question.trim() : "";
  const token = typeof body.token === "string" ? body.token : "";
  if (!question) throw createError({ statusCode: 400, statusMessage: "Ask a question." });
  if (question.length > MAX_QUESTION) throw createError({ statusCode: 400, statusMessage: `Keep questions under ${MAX_QUESTION} characters.` });
  if (!token || token.length > 4096) throw createError({ statusCode: 403, statusMessage: "Verification failed." });

  const secret = String(config.turnstileSecretKey || "");
  const apiKey = String(config.anthropicApiKey || "");
  if (!secret || !apiKey) {
    console.error("ask: missing NUXT_TURNSTILE_SECRET_KEY or NUXT_ANTHROPIC_API_KEY");
    throw createError({ statusCode: 503, statusMessage: "Search is not available right now." });
  }

  const ip = getRequestHeader(event, "cf-connecting-ip") ?? undefined;
  // Per-IP limit, set in wrangler.jsonc. If it is missing or fails, carry on: Turnstile and the Anthropic spend limit
  // still apply, and a limiter fault should not take search down.
  const limiter = (event.context.cloudflare?.env as { ASK_RATE_LIMITER?: RateLimiter } | undefined)?.ASK_RATE_LIMITER;
  let allowed = true;
  if (limiter && ip) {
    try {
      allowed = (await limiter.limit({ key: ip })).success;
    } catch (e) {
      console.error("ask: rate limiter error", e instanceof Error ? e.message : e);
    }
  } else if (!limiter && !import.meta.dev) {
    console.error("ask: missing ASK_RATE_LIMITER binding");
  }
  if (!allowed) throw createError({ statusCode: 429, statusMessage: "Too many questions right now. Try again shortly." });

  let human = false;
  try {
    human = await verifyTurnstile(secret, token, ip);
  } catch (e) {
    console.error("ask: turnstile verification error", e instanceof Error ? e.message : e);
  }
  if (!human) throw createError({ statusCode: 403, statusMessage: "Verification failed." });

  const client = new Anthropic({ apiKey, maxRetries: 1, timeout: 15_000 });
  try {
    const res = await client.messages.parse({
      model: MODEL,
      max_tokens: 1024,
      output_config: { effort: "low", format: zodOutputFormat(Intent) },
      system: SYSTEM,
      messages: [{ role: "user", content: question }],
    });
    // A refusal comes back as HTTP 200; treat it, or any unparsed output, as a question the box can't answer.
    if (res.stop_reason !== "end_turn" || !res.parsed_output) return UNKNOWN;
    const out = res.parsed_output;
    const name = (s: string | null) => (s && s.trim() ? s.trim().slice(0, 80) : null);
    return { intent: out.intent, a: name(out.a), b: out.intent === "relate" ? name(out.b) : null };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) {
      throw createError({ statusCode: 429, statusMessage: "Too many questions right now. Try again shortly." });
    }
    // Log the status only: never the key, the raw response or a stack trace to the visitor.
    console.error("ask: model call failed", e instanceof Anthropic.APIError ? e.status : e instanceof Error ? e.name : "unknown");
    throw createError({ statusCode: 502, statusMessage: "Search is not available right now." });
  }
});
