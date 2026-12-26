import type { Quadrant } from "./types";

export const QUADRANT_ORDER: Quadrant[] = ["do_now", "quick_win", "schedule", "later"];

export const QUADRANT_META: Record<
  Quadrant,
  { emoji: string; label: string; hint: string; badge: string; panel: string }
> = {
  do_now: {
    emoji: "🔥",
    label: "Abhi karo",
    hint: "Urgent + important",
    badge: "border-chili/40 bg-chili/15 text-chili",
    panel: "border-chili/30 bg-chili/5",
  },
  quick_win: {
    emoji: "⚡",
    label: "Jaldi niptao",
    hint: "Urgent, less important",
    badge: "border-saffron/40 bg-saffron/15 text-saffron-2",
    panel: "border-saffron/30 bg-saffron/5",
  },
  schedule: {
    emoji: "📅",
    label: "Plan karo",
    hint: "Important, not urgent",
    badge: "border-sky-400/40 bg-sky-400/10 text-sky-300",
    panel: "border-sky-400/25 bg-sky-400/5",
  },
  later: {
    emoji: "💤",
    label: "Baad mein",
    hint: "Neither — chill",
    badge: "border-line bg-card-2 text-muted",
    panel: "border-line bg-card/50",
  },
};

export const pct = (p: number) => `${Math.round(p * 100)}%`;
