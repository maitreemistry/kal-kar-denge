"use client";

import type { Task } from "@/lib/types";
import { fmtWhen, isOverdue } from "@/lib/client";
import { getLang } from "@/lib/languages";

const PRIORITY_STYLE: Record<Task["priority"], string> = {
  high: "bg-chili/15 text-chili border-chili/30",
  medium: "bg-saffron/15 text-saffron-2 border-saffron/30",
  low: "bg-leaf/10 text-leaf border-leaf/25",
};

const CATEGORY_EMOJI: Record<Task["category"], string> = {
  work: "💼",
  study: "📚",
  home: "🏠",
  money: "💸",
  health: "💪",
  family: "👨‍👩‍👧",
  errand: "🛵",
  other: "📌",
};

interface Props {
  task: Task;
  speaking: boolean;
  onToggleStep: (i: number) => void;
  onDone: () => void;
  onSnooze: () => void;
  onDelete: () => void;
  onSpeak: () => void;
}

export default function TaskCard({ task, speaking, onToggleStep, onDone, onSnooze, onDelete, onSpeak }: Props) {
  const locale = getLang(task.lang).locale;
  const stepsDone = task.steps.filter((s) => s.done).length;
  const overdue = !task.done && isOverdue(task.dueAt);

  return (
    <li
      className={`slide-up rounded-2xl border p-4 sm:p-5 transition ${
        task.done ? "border-line/60 bg-card/40 opacity-60" : "border-line bg-card hover:border-saffron/40"
      }`}
    >
      <div className="flex items-start gap-3">
        <button
          onClick={onDone}
          aria-label={task.done ? "Mark as not done" : "Mark as done"}
          className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 transition ${
            task.done ? "border-leaf bg-leaf text-ink" : "border-muted/60 hover:border-leaf"
          }`}
        >
          {task.done && "✓"}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className={`text-base font-semibold leading-snug sm:text-lg ${task.done ? "line-through" : ""}`}>
              <span className="mr-1.5">{CATEGORY_EMOJI[task.category]}</span>
              {task.title}
            </h3>
            <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide ${PRIORITY_STYLE[task.priority]}`}>
              {task.priority}
            </span>
            {task.snoozes > 0 && (
              <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted" title="Times snoozed">
                😅 ×{task.snoozes}
              </span>
            )}
          </div>

          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {task.dueAt && (
              <span className={overdue ? "font-semibold text-chili" : ""}>
                📅 {overdue ? "Overdue · " : "Due "}
                {fmtWhen(task.dueAt, locale)}
              </span>
            )}
            {task.remindAt && !task.done && <span>⏰ Nudge {fmtWhen(task.remindAt, locale)}</span>}
            <span>⏱ ~{task.estMinutes} min</span>
            {task.steps.length > 0 && (
              <span>
                ✅ {stepsDone}/{task.steps.length} steps
              </span>
            )}
          </div>

          {task.steps.length > 0 && (
            <ol className="mt-3 space-y-1.5">
              {task.steps.map((s, i) => (
                <li key={i}>
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                    <input
                      type="checkbox"
                      checked={s.done}
                      onChange={() => onToggleStep(i)}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--color-leaf)]"
                    />
                    <span className={s.done ? "text-muted line-through" : "text-cream/90"}>
                      {i === 0 && !s.done && (
                        <span className="mr-1.5 rounded bg-saffron/15 px-1.5 py-0.5 text-[10px] font-semibold text-saffron-2">
                          2-MIN START
                        </span>
                      )}
                      {s.text}
                    </span>
                  </label>
                </li>
              ))}
            </ol>
          )}

          {task.nudge && !task.done && (
            <p className="mt-3 rounded-xl border border-saffron/20 bg-saffron/5 px-3 py-2 text-sm italic text-saffron-2">
              “{task.nudge}”
            </p>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {!task.done && (
              <>
                <button
                  onClick={onSpeak}
                  className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card-2 px-3 py-1.5 text-xs font-medium hover:border-saffron/50"
                >
                  {speaking ? (
                    <span className="eq text-saffron">
                      <span />
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : (
                    "🔊"
                  )}{" "}
                  Nudge suno
                </button>
                <button
                  onClick={onSnooze}
                  className="rounded-full border border-line bg-card-2 px-3 py-1.5 text-xs font-medium hover:border-saffron/50"
                  title="Snooze until tomorrow 9:30 AM"
                >
                  😅 Kal kar denge
                </button>
              </>
            )}
            <button
              onClick={onDelete}
              className="rounded-full px-3 py-1.5 text-xs text-muted hover:text-chili"
              aria-label="Delete task"
            >
              Delete
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}
