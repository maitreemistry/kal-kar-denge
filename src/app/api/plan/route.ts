// The agent brain: messy brain-dump -> structured, scheduled tasks, using Sarvam 105B.
import { handle, MODELS, sarvamJson, SarvamError } from "@/lib/sarvam";
import { rateLimit } from "@/lib/ratelimit";
import { getLang } from "@/lib/languages";
import type { Category, PlannedTask, PlanResponse, Priority } from "@/lib/types";

export const maxDuration = 60;

const MAX_INPUT = 2000;
const PRIORITIES: Priority[] = ["high", "medium", "low"];
const CATEGORIES: Category[] = ["work", "study", "home", "money", "health", "family", "errand", "other"];

const PLAN_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "tasks"],
  properties: {
    reply: { type: "string" },
    tasks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "steps", "due_at", "remind_at", "priority", "category", "est_minutes", "nudge"],
        properties: {
          title: { type: "string" },
          steps: { type: "array", items: { type: "string" } },
          due_at: { type: ["string", "null"] },
          remind_at: { type: "string" },
          priority: { type: "string", enum: PRIORITIES },
          category: { type: "string", enum: CATEGORIES },
          est_minutes: { type: "integer" },
          nudge: { type: "string" },
        },
      },
    },
  },
};

function systemPrompt(langInstruction: string, now: string, tz: string) {
  return `You are "Kal Kar Denge", a warm, witty Indian productivity agent for procrastinators.
The user dumps everything on their mind by voice. The text is often Hinglish / code-mixed and may contain speech-recognition errors. Understand intent, not literal words.

Your job:
1. Extract EVERY actionable task (ignore filler and feelings, never invent tasks).
2. For each task:
   - title: short and clear (max 8 words).
   - steps: 2-5 tiny concrete steps. The FIRST step must take under 2 minutes (to beat procrastination).
   - due_at: deadline if stated or clearly implied, else null. Resolve "aaj", "kal", "parso", "shaam ko", "raat tak", "weekend", "next Monday", "month end" relative to NOW.
   - remind_at: when to nudge the user. Before the deadline with enough time to finish (e.g. 1-3 hours before; for date-only deadlines, 09:30 that morning or earlier). If no deadline, pick a sensible time today/tomorrow. Never between 23:00 and 07:00. Must be in the future.
   - priority: high / medium / low (deadline closeness, money/health/legal impact).
   - category: one of ${CATEGORIES.join(", ")}.
   - est_minutes: realistic estimate.
   - nudge: one short, funny, caring-but-sarcastic desi nudge line (max 110 characters), like an elder sibling. Mention the task.
3. reply: 1-2 short sentences summarising the plan in a friendly spoken tone (max 220 characters).

OUTPUT LANGUAGE for title, steps, nudge and reply: ${langInstruction}
All datetimes: ISO 8601 with the user's UTC offset, e.g. 2026-12-26T09:30:00+05:30.
NOW (user's local time): ${now} (timezone: ${tz}).
If there are no actionable tasks, return an empty tasks array and a playful reply asking what they need to get done.
Respond with JSON only, matching: {"reply": string, "tasks": [{"title","steps","due_at","remind_at","priority","category","est_minutes","nudge"}]}`;
}

interface ChatResponse {
  choices: { message: { content: string | null }; finish_reason: string }[];
}

async function callPlanner(messages: unknown[], structured: boolean): Promise<string> {
  const data = await sarvamJson<ChatResponse>("/v2/chat/completions", {
    model: MODELS.chat,
    messages,
    temperature: 0.4,
    max_tokens: 4096,
    reasoning_effort: "low",
    response_format: structured
      ? { type: "json_schema", json_schema: { name: "task_plan", schema: PLAN_SCHEMA, strict: true } }
      : { type: "json_object" },
  });
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new SarvamError("The planner returned an empty answer. Please try again.", 502);
  return content;
}

function parseJson(text: string): unknown {
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new SarvamError("Couldn't understand the planner's answer. Please try again.", 502);
  }
}

function validDate(s: unknown): string | null {
  if (typeof s !== "string" || !s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : s;
}

function normalise(raw: unknown): PlanResponse {
  const obj = (raw ?? {}) as { reply?: unknown; tasks?: unknown };
  const tasks = Array.isArray(obj.tasks) ? obj.tasks : [];
  const now = Date.now();
  return {
    reply: typeof obj.reply === "string" ? obj.reply.slice(0, 400) : "",
    tasks: tasks.slice(0, 15).map((t): PlannedTask => {
      const x = (t ?? {}) as Record<string, unknown>;
      const due = validDate(x.due_at);
      let remind = validDate(x.remind_at);
      if (!remind || new Date(remind).getTime() < now) {
        // Fallback: 30 minutes from now.
        remind = new Date(now + 30 * 60_000).toISOString();
      }
      return {
        title: String(x.title ?? "Task").slice(0, 120),
        steps: (Array.isArray(x.steps) ? x.steps : []).map((s) => String(s).slice(0, 200)).slice(0, 6),
        due_at: due,
        remind_at: remind,
        priority: PRIORITIES.includes(x.priority as Priority) ? (x.priority as Priority) : "medium",
        category: CATEGORIES.includes(x.category as Category) ? (x.category as Category) : "other",
        est_minutes: Math.max(1, Math.min(600, Math.round(Number(x.est_minutes) || 15))),
        nudge: String(x.nudge ?? "").slice(0, 200),
      };
    }),
  };
}

export const POST = handle(async (req) => {
  rateLimit(req, "plan", 15, 10 * 60_000);

  const body = (await req.json()) as { text?: string; lang?: string; now?: string; tz?: string };
  const text = (body.text ?? "").trim().slice(0, MAX_INPUT);
  if (!text) throw new SarvamError("Kuch toh bolo! Tell me what you need to get done.", 400);

  const lang = getLang(body.lang);
  const now = body.now || new Date().toISOString();
  const tz = body.tz || "Asia/Kolkata";

  const messages = [
    { role: "system", content: systemPrompt(lang.llm, now, tz) },
    { role: "user", content: text },
  ];

  let content: string;
  try {
    content = await callPlanner(messages, true);
  } catch (err) {
    // If structured outputs are rejected, fall back to plain JSON mode.
    if (err instanceof SarvamError && err.status === 400) content = await callPlanner(messages, false);
    else throw err;
  }

  return Response.json(normalise(parseJson(content)));
});
