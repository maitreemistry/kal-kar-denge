// Decide what to do first, using Sarvam Prism (Decisions API).
// For each task, Prism returns calibrated probabilities for an Eisenhower quadrant
// and for "is this urgent in the next 24h?", so priorities come with real confidence numbers.
import { handle, sarvamJson, SarvamError } from "@/lib/sarvam";
import { rateLimit } from "@/lib/ratelimit";
import type { Quadrant } from "@/lib/types";

const MAX_TASKS = 12;

const QUADRANTS: Record<Quadrant, string> = {
  do_now:
    "Urgent AND important: real consequences (money, health, legal, a deadline, people waiting) if it is not done in the next ~24 hours.",
  schedule: "Important but NOT urgent: it matters, but the deadline is days away or there is no deadline.",
  quick_win: "Urgent but LOW importance: time-sensitive, small consequences, quick to finish.",
  later: "Neither urgent nor important: nice to do, nothing bad happens if it waits.",
};

interface InTask {
  id: string;
  title: string;
  dueAt: string | null;
  estMinutes: number;
  category: string;
}

interface PrismAnswer {
  type: "choice" | "noul";
  choice?: string;
  confidence?: number;
  probabilities?: Record<string, number>;
  noul?: number;
}

function hoursLeft(due: string | null): string {
  if (!due) return "";
  const h = (new Date(due).getTime() - Date.now()) / 3_600_000;
  if (Number.isNaN(h)) return "";
  if (h < 0) return " (OVERDUE)";
  return h < 48 ? ` (in ${Math.round(h)} hours)` : ` (in ${Math.round(h / 24)} days)`;
}

export const POST = handle(async (req) => {
  rateLimit(req, "prism", 20, 10 * 60_000);
  const { tasks, now } = (await req.json()) as { tasks?: InTask[]; now?: string };
  const list = (tasks ?? []).slice(0, MAX_TASKS);
  if (!list.length) throw new SarvamError("No tasks to prioritize.", 400);

  const state =
    `NOW (user's local time): ${now ?? new Date().toISOString()}\n` +
    `The user's pending tasks:\n` +
    list
      .map(
        (t, i) =>
          `#${i + 1}: "${String(t.title).slice(0, 120)}" | deadline: ${t.dueAt ?? "none"}${hoursLeft(t.dueAt)} | estimated ${t.estMinutes} min | category: ${t.category}`,
      )
      .join("\n");

  const questions: Record<string, unknown> = {};
  list.forEach((t, i) => {
    questions[`q${i}`] = {
      type: "choice",
      instructions: `Classify ONLY task #${i + 1} ("${String(t.title).slice(0, 80)}") into an Eisenhower quadrant, judging by its deadline relative to NOW and its consequences.`,
      criteria: QUADRANTS,
    };
    questions[`u${i}`] = {
      type: "noul",
      instructions: `Must task #${i + 1} ("${String(t.title).slice(0, 80)}") be done within the next 24 hours from NOW?`,
    };
  });

  const data = await sarvamJson<{ answers: Record<string, PrismAnswer> }>("/v2/systemone", {
    model: "sarvam-prism",
    state,
    questions,
  });

  const result: Record<string, { quadrant: Quadrant; confidence: number; urgency: number }> = {};
  list.forEach((t, i) => {
    const q = data.answers?.[`q${i}`];
    const u = data.answers?.[`u${i}`];
    const quadrant = (q?.choice && q.choice in QUADRANTS ? q.choice : "schedule") as Quadrant;
    result[t.id] = {
      quadrant,
      confidence: q?.probabilities?.[quadrant] ?? q?.confidence ?? 0,
      urgency: typeof u?.noul === "number" ? u.noul : 0,
    };
  });

  return Response.json({ priorities: result });
});
