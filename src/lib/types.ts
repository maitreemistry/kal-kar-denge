export type Priority = "high" | "medium" | "low";
export type Quadrant = "do_now" | "schedule" | "quick_win" | "later";

/** Sarvam Prism's verdict for a task. */
export interface PrismScore {
  quadrant: Quadrant;
  confidence: number; // probability of the chosen quadrant
  urgency: number; // probability it must be done in the next 24h
}

export type Category = "work" | "study" | "home" | "money" | "health" | "family" | "errand" | "other";

/** What the planner API returns for each task. */
export interface PlannedTask {
  title: string;
  steps: string[];
  due_at: string | null;
  remind_at: string;
  priority: Priority;
  category: Category;
  est_minutes: number;
  nudge: string;
}

export interface PlanResponse {
  reply: string;
  tasks: PlannedTask[];
}

/** A task as stored in the browser. */
export interface Task {
  id: string;
  title: string;
  steps: { text: string; done: boolean }[];
  dueAt: string | null;
  remindAt: string | null;
  priority: Priority;
  category: Category;
  estMinutes: number;
  nudge: string;
  lang: string;
  done: boolean;
  snoozes: number;
  reminded: boolean;
  createdAt: string;
  prism?: PrismScore;
}
