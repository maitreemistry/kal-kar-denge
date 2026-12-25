// Browser-side helpers.

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

/** Current local time as ISO 8601 with offset + weekday, for the planner. */
export function localNow(): { now: string; tz: string } {
  const d = new Date();
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, "0");
  const local = new Date(d.getTime() + off * 60_000).toISOString().slice(0, 19);
  const weekday = d.toLocaleDateString("en-US", { weekday: "long" });
  return {
    now: `${local}${sign}${pad(off / 60)}:${pad(off % 60)} (${weekday})`,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
  };
}

/** "today 6:30 PM", "tomorrow 9:30 AM", "Mon, 29 Dec 5 PM" in the user's language. */
export function fmtWhen(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(d) - startOf(new Date())) / 86_400_000);
  const time = d.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" });
  if (days >= -1 && days <= 1) {
    const rel = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(days, "day");
    return `${rel} ${time}`;
  }
  return `${d.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" })} ${time}`;
}

export function isOverdue(iso: string | null): boolean {
  return !!iso && new Date(iso).getTime() < Date.now();
}

/** Tomorrow 9:30 local — the spirit of "kal kar denge". */
export function tomorrowMorning(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 30, 0, 0);
  return d.toISOString();
}

// ---- Voice playback (Bulbul via /api/speak) with a small in-memory cache ----

const audioCache = new Map<string, string>();
let current: HTMLAudioElement | null = null;

export async function speak(text: string, lang: string, onEnd?: () => void): Promise<void> {
  const key = `${lang}|${text}`;
  let url = audioCache.get(key);
  if (!url) {
    const res = await fetch("/api/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, lang }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      throw new Error(j.error || "Couldn't generate voice.");
    }
    url = URL.createObjectURL(await res.blob());
    audioCache.set(key, url);
  }
  current?.pause();
  const audio = new Audio(url);
  current = audio;
  audio.onended = () => onEnd?.();
  audio.onerror = () => onEnd?.();
  await audio.play().catch((e) => {
    onEnd?.();
    throw e;
  });
}

export function stopSpeaking() {
  current?.pause();
  current = null;
}
