// Deterministic date resolution. The LLM says *what* the user meant ("friday", "18:00"),
// and this code turns that into an exact timestamp, so dates are never hallucinated.

export const DAY_TOKENS = [
  "none",
  "today",
  "tomorrow",
  "day_after_tomorrow",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
  "weekend",
  "next_week",
  "month_end",
] as const;

const WEEKDAY_INDEX: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

export interface Clock {
  /** UTC-midnight timestamp of the user's local calendar date. */
  base: number;
  weekday: number;
  offset: string; // e.g. "+05:30"
  nowMs: number;
}

const DAY = 86_400_000;

export function parseNow(now: string | undefined): Clock {
  const m = (now ?? "").match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2})?([+-]\d{2}:\d{2}|Z)?/);
  const nowMs = Date.now();
  if (!m) {
    // Fall back to IST.
    const ist = new Date(nowMs + 330 * 60_000);
    const base = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
    return { base, weekday: ist.getUTCDay(), offset: "+05:30", nowMs };
  }
  const base = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const offset = !m[6] || m[6] === "Z" ? "+00:00" : m[6];
  return { base, weekday: new Date(base).getUTCDay(), offset, nowMs };
}

/** Resolve a day token (or YYYY-MM-DD) to the UTC-midnight timestamp of that local date. */
export function resolveDay(token: unknown, c: Clock): number | null {
  const t = String(token ?? "").trim().toLowerCase().replace(/\s+/g, "_");
  if (!t || t === "none" || t === "null") return null;
  if (t === "today") return c.base;
  if (t === "tomorrow") return c.base + DAY;
  if (t === "day_after_tomorrow") return c.base + 2 * DAY;
  if (t in WEEKDAY_INDEX) {
    const diff = (WEEKDAY_INDEX[t] - c.weekday + 7) % 7 || 7; // always the NEXT one
    return c.base + diff * DAY;
  }
  if (t === "weekend") {
    if (c.weekday === 6 || c.weekday === 0) return c.base;
    return c.base + (6 - c.weekday) * DAY;
  }
  if (t === "next_week") return c.base + (((1 - c.weekday + 7) % 7) || 7) * DAY;
  if (t === "month_end") {
    const d = new Date(c.base);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0);
  }
  const m = t.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    let ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    if (Number.isNaN(ms)) return null;
    // Year slips (e.g. 2025 instead of 2026): roll forward to the next occurrence.
    for (let i = 0; i < 3 && ms < c.base; i++) {
      const d = new Date(ms);
      ms = Date.UTC(d.getUTCFullYear() + 1, d.getUTCMonth(), d.getUTCDate());
    }
    return ms - c.base > 400 * DAY ? null : ms;
  }
  return null;
}

/** Combine a resolved day with "HH:MM" into an ISO string in the user's offset. */
export function toISO(day: number | null, time: unknown, c: Clock, fallbackTime: string): string | null {
  if (day === null) return null;
  const tm = String(time ?? "").match(/^(\d{1,2}):(\d{2})/) ?? fallbackTime.match(/^(\d{1,2}):(\d{2})/)!;
  const hh = Math.min(23, +tm[1]);
  const mm = Math.min(59, +tm[2]);
  const date = new Date(day).toISOString().slice(0, 10);
  return `${date}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00${c.offset}`;
}

export function ms(iso: string | null): number {
  return iso ? new Date(iso).getTime() : NaN;
}
