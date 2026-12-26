// The agent brain: messy brain-dump -> structured, scheduled tasks, using Sarvam 105B.
import { handle, MODELS, sarvamJson, SarvamError } from "@/lib/sarvam";
import { rateLimit } from "@/lib/ratelimit";
import { getLang } from "@/lib/languages";
import { DAY_TOKENS, ms, parseNow, resolveDay, toISO, type Clock } from "@/lib/when";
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
        required: [
          "title",
          "steps",
          "due_day",
          "due_time",
          "remind_day",
          "remind_time",
          "priority",
          "category",
          "est_minutes",
          "nudge",
        ],
        properties: {
          title: { type: "string" },
          steps: { type: "array", items: { type: "string" } },
          due_day: { type: "string" },
          due_time: { type: "string" },
          remind_day: { type: "string" },
          remind_time: { type: "string" },
          priority: { type: "string", enum: PRIORITIES },
          category: { type: "string", enum: CATEGORIES },
          est_minutes: { type: "integer" },
          nudge: { type: "string" },
        },
      },
    },
  },
};

function systemPrompt(langInstruction: string, now: string) {
  return `You are "Kal Kar Denge", a warm, witty Indian productivity agent for procrastinators.
The user dumps everything on their mind by voice. The text is often Hinglish / code-mixed and may contain speech-recognition errors. Understand intent, not literal words.

Your job:
1. Extract EVERY actionable task (ignore filler and feelings, never invent tasks).
2. For each task:
   - title: short and clear (max 8 words).
   - steps: 2-5 tiny concrete steps. The FIRST step must take under 2 minutes (to beat procrastination).
   - due_day: the deadline day. One of: ${DAY_TOKENS.join(", ")} — or an exact date "YYYY-MM-DD" only if the user says a calendar date (e.g. "15 January"). Weekday names mean the NEXT such day. Use "none" if no deadline is stated or implied. ("kal" = tomorrow, "parso" = day_after_tomorrow, "Friday tak" = friday, "weekend pe" = weekend, "mahine ke end tak" = month_end.)
   - due_time: "HH:MM" 24-hour if a time is said or implied ("subah" 09:00, "dopahar" 14:00, "shaam ko" 18:00, "raat ko" 21:00, "raat tak" 23:00, "EOD" 18:00), otherwise "".
   - remind_day / remind_time: when to nudge the user, same formats. Pick a time BEFORE the deadline with enough time to finish (e.g. a few hours before; for big tasks the day before). If there is no deadline, choose a sensible time later today or tomorrow. Never between 23:00 and 07:00.
   - priority: high / medium / low (deadline closeness, money/health/legal impact).
   - category: one of ${CATEGORIES.join(", ")}.
   - est_minutes: realistic estimate.
   - nudge: one short, funny, caring-but-sarcastic desi nudge line (max 110 characters), like an elder sibling. Mention the task.
3. reply: 1-2 short sentences summarising the plan in a friendly spoken tone (max 220 characters).

OUTPUT LANGUAGE for title, steps, nudge and reply: ${langInstruction}
Keep due_day, due_time, remind_day, remind_time, priority and category in English exactly as specified.
NOW: ${now}.
If there are no actionable tasks, return an empty tasks array and a playful reply asking what they need to get done.
Respond with JSON only, exactly in this shape:
{"reply": "...", "tasks": [{"title": "...", "steps": ["...", "..."], "due_day": "friday", "due_time": "17:00", "remind_day": "thursday", "remind_time": "19:00", "priority": "high", "category": "work", "est_minutes": 45, "nudge": "..."}]}`;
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

const HOUR = 3_600_000;

function schedule(x: Record<string, unknown>, c: Clock): { due: string | null; remind: string } {
  let due = toISO(resolveDay(x.due_day, c), x.due_time, c, "23:59");
  // "shaam ko" said at night: a deadline that has already passed today means tomorrow.
  if (due && ms(due) < c.nowMs) due = toISO(resolveDay("tomorrow", c), x.due_time, c, "23:59");

  let remind = toISO(resolveDay(x.remind_day, c), x.remind_time, c, "09:30");
  const r = ms(remind);
  const d = ms(due);
  const bad = !remind || r < c.nowMs || (due !== null && r > d);
  if (bad) {
    const target = d > c.nowMs ? Math.max(c.nowMs + 10 * 60_000, d - 2 * HOUR) : c.nowMs + 30 * 60_000;
    remind = new Date(target).toISOString();
  }
  return { due, remind: remind! };
}

function normalise(raw: unknown, c: Clock): PlanResponse {
  const obj = (raw ?? {}) as { reply?: unknown; tasks?: unknown };
  const tasks = Array.isArray(obj.tasks) ? obj.tasks : [];
  return {
    reply: typeof obj.reply === "string" ? obj.reply.slice(0, 400) : "",
    tasks: tasks.slice(0, 15).map((t): PlannedTask => {
      const x = (t ?? {}) as Record<string, unknown>;
      const { due, remind } = schedule(x, c);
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
  const clock = parseNow(body.now);
  const now = body.now || new Date().toISOString();

  const messages = [
    { role: "system", content: systemPrompt(lang.llm, now) },
    { role: "user", content: text },
  ];

  let content: string;
  try {
    content = await callPlanner(messages, false);
  } catch (err) {
    // Retry once with strict JSON-schema decoding if plain JSON mode fails.
    if (err instanceof SarvamError && err.status !== 429) content = await callPlanner(messages, true);
    else throw err;
  }

  return Response.json(normalise(parseJson(content), clock));
});
