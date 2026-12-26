"use client";

import type { Task } from "@/lib/types";
import { QUADRANT_META, QUADRANT_ORDER, pct } from "@/lib/quadrants";
import { fmtWhen } from "@/lib/client";
import { getLang } from "@/lib/languages";
import { CATEGORY_EMOJI } from "./TaskCard";

interface Props {
  tasks: Task[];
  onOpen: (id: string) => void;
  onDone: (id: string) => void;
}

/** Eisenhower matrix, with each task placed by Sarvam Prism. */
export default function Matrix({ tasks, onOpen, onDone }: Props) {
  const pending = tasks.filter((t) => !t.done);
  const unscored = pending.filter((t) => !t.prism);

  return (
    <div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {QUADRANT_ORDER.map((q) => {
          const meta = QUADRANT_META[q];
          const items = pending
            .filter((t) => t.prism?.quadrant === q)
            .sort((a, b) => (b.prism?.urgency ?? 0) - (a.prism?.urgency ?? 0));
          return (
            <section key={q} className={`min-h-36 rounded-2xl border p-4 ${meta.panel}`}>
              <header className="mb-3 flex items-baseline justify-between">
                <h3 className="font-bold">
                  {meta.emoji} {meta.label}
                </h3>
                <span className="text-[11px] uppercase tracking-wider text-muted">{meta.hint}</span>
              </header>
              {items.length === 0 ? (
                <p className="text-xs text-muted/70">Kuch nahi 🎉</p>
              ) : (
                <ul className="space-y-2">
                  {items.map((t) => (
                    <li key={t.id} className="flex items-center gap-2 rounded-xl border border-line/70 bg-ink/40 px-3 py-2">
                      <button
                        onClick={() => onDone(t.id)}
                        aria-label="Mark as done"
                        className="h-4 w-4 shrink-0 rounded-full border-2 border-muted/60 hover:border-leaf"
                      />
                      <button onClick={() => onOpen(t.id)} className="min-w-0 flex-1 text-left">
                        <span className="block truncate text-sm font-medium">
                          {CATEGORY_EMOJI[t.category]} {t.title}
                        </span>
                        <span className="block text-[11px] text-muted">
                          {t.dueAt ? `Due ${fmtWhen(t.dueAt, getLang(t.lang).locale)} · ` : ""}24h urgency{" "}
                          {pct(t.prism?.urgency ?? 0)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
      {unscored.length > 0 && (
        <p className="mt-3 text-xs text-muted">
          {unscored.length} task(s) not scored yet. Tap “🎯 Re-prioritize” to let Sarvam Prism place them.
        </p>
      )}
    </div>
  );
}
