"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import TaskCard from "./TaskCard";
import Matrix from "./Matrix";
import { QUADRANT_ORDER } from "@/lib/quadrants";
import { LANGS, getLang, type LangId } from "@/lib/languages";
import { localNow, speak, stopSpeaking, tomorrowMorning, uid } from "@/lib/client";
import type { PlanResponse, PrismScore, Task } from "@/lib/types";

const TASKS_KEY = "kkd.tasks.v1";
const LANG_KEY = "kkd.lang.v1";
const MAX_SECONDS = 29;

type Phase = "idle" | "recording" | "transcribing" | "planning";

interface Toast {
  id: string;
  taskId: string;
  title: string;
  nudge: string;
}

const PRIORITY_RANK = { high: 0, medium: 1, low: 2 } as const;

function quadrantRank(t: Task) {
  return t.prism ? QUADRANT_ORDER.indexOf(t.prism.quadrant) : 1.5;
}

/** Pending first; then Sarvam Prism's quadrant; then whatever is due soonest. */
function sortTasks(a: Task, b: Task) {
  if (a.done !== b.done) return a.done ? 1 : -1;
  const qa = quadrantRank(a);
  const qb = quadrantRank(b);
  if (qa !== qb) return qa - qb;
  const ta = new Date(a.remindAt ?? a.dueAt ?? "2999-01-01").getTime();
  const tb = new Date(b.remindAt ?? b.dueAt ?? "2999-01-01").getTime();
  if (ta !== tb) return ta - tb;
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
}

function loadTasks(): Task[] {
  try {
    const raw = localStorage.getItem(TASKS_KEY);
    return raw ? (JSON.parse(raw) as Task[]) : [];
  } catch {
    return [];
  }
}

function loadLang(): LangId {
  const l = localStorage.getItem(LANG_KEY);
  return LANGS.some((x) => x.id === l) ? (l as LangId) : "hinglish";
}

export default function App() {
  const [lang, setLang] = useState<LangId>(loadLang);
  const [tasks, setTasks] = useState<Task[]>(loadTasks);
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [input, setInput] = useState("");
  const [reply, setReply] = useState("");
  const [error, setError] = useState("");
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [view, setView] = useState<"list" | "matrix">("list");
  const [prismBusy, setPrismBusy] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tasksRef = useRef<Task[]>(tasks);
  const langRef = useRef<LangId>(lang);

  const L = getLang(lang);

  // ---------- persistence ----------
  useEffect(() => {
    tasksRef.current = tasks;
    localStorage.setItem(TASKS_KEY, JSON.stringify(tasks));
  }, [tasks]);

  useEffect(() => {
    langRef.current = lang;
    localStorage.setItem(LANG_KEY, lang);
  }, [lang]);

  // ---------- voice playback ----------
  const say = useCallback(async (id: string, text: string, langId: string) => {
    if (!text) return;
    setSpeakingId(id);
    try {
      await speak(text, langId, () => setSpeakingId((cur) => (cur === id ? null : cur)));
    } catch (e) {
      setSpeakingId(null);
      setError(e instanceof Error ? e.message : "Couldn't play voice.");
    }
  }, []);

  // ---------- reminders ----------
  const fireReminder = useCallback(
    (t: Task) => {
      setToasts((prev) => [...prev, { id: uid(), taskId: t.id, title: t.title, nudge: t.nudge }]);
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          new Notification(`⏰ ${t.title}`, { body: t.nudge || "Chalo, shuru karo!", tag: t.id });
        } catch {}
      }
      say(`toast-${t.id}`, t.nudge || t.title, t.lang);
    },
    [say],
  );

  useEffect(() => {
    const tick = () => {
      const now = Date.now();
      const due = tasksRef.current
        .filter((t) => !t.done && !t.reminded && t.remindAt && new Date(t.remindAt).getTime() <= now)
        .slice(0, 3);
      if (!due.length) return;
      const ids = new Set(due.map((t) => t.id));
      setTasks((prev) => prev.map((t) => (ids.has(t.id) ? { ...t, reminded: true } : t)));
      due.forEach((t, i) => setTimeout(() => fireReminder(t), i * 4000));
    };
    const id = setInterval(tick, 10_000);
    const first = setTimeout(tick, 1500);
    return () => {
      clearInterval(id);
      clearTimeout(first);
    };
  }, [fireReminder]);

  // ---------- prioritizing (Sarvam Prism) ----------
  const prioritize = useCallback(async (list?: Task[]) => {
    const pending = (list ?? tasksRef.current).filter((t) => !t.done).slice(0, 12);
    if (!pending.length) return;
    setPrismBusy(true);
    try {
      const res = await fetch("/api/prioritize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          now: localNow().now,
          tasks: pending.map((t) => ({
            id: t.id,
            title: t.title,
            dueAt: t.dueAt,
            estMinutes: t.estMinutes,
            category: t.category,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Prioritizing failed.");
      const scores = data.priorities as Record<string, PrismScore>;
      setTasks((prev) => prev.map((t) => (scores[t.id] ? { ...t, prism: scores[t.id] } : t)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Prioritizing failed.");
    } finally {
      setPrismBusy(false);
    }
  }, []);

  // ---------- translating (Sarvam Translate / Transliterate) ----------
  const translateTasks = useCallback(async () => {
    const target = langRef.current;
    const foreign = tasksRef.current.filter((t) => !t.done && t.lang !== target).slice(0, 15);
    if (!foreign.length) return;
    setTranslating(true);
    setError("");
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          items: foreign.map((t) => ({ id: t.id, lang: t.lang, texts: [t.title, t.nudge, ...t.steps.map((s) => s.text)] })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Translation failed.");
      const byId = Object.fromEntries((data.items as { id: string; texts: string[] }[]).map((i) => [i.id, i.texts]));
      setTasks((prev) =>
        prev.map((t) => {
          const texts = byId[t.id];
          if (!texts) return t;
          const [title, nudge, ...steps] = texts;
          return {
            ...t,
            title: title || t.title,
            nudge: nudge || t.nudge,
            steps: t.steps.map((s, i) => ({ ...s, text: steps[i] || s.text })),
            lang: data.target,
          };
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Translation failed.");
    } finally {
      setTranslating(false);
    }
  }, []);

  // ---------- "Abhi kya karun?" — pick the single next thing to do ----------
  const whatNow = useCallback(() => {
    const next = [...tasksRef.current].sort(sortTasks).find((t) => !t.done);
    if (!next) {
      setReply("Sab kaam ho gaya! 🎉 Chai pi lo.");
      return;
    }
    const step = next.steps.find((s) => !s.done)?.text ?? "";
    setView("list");
    setFocusId(next.id);
    setTimeout(() => document.getElementById(`task-${next.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
    setTimeout(() => setFocusId((cur) => (cur === next.id ? null : cur)), 8000);
    say(next.id, step ? `${next.title}. ${step}` : next.title, next.lang);
  }, [say]);

  // ---------- planning ----------
  const runPlan = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      setError("");
      setPhase("planning");
      try {
        const res = await fetch("/api/plan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: clean, lang: langRef.current, ...localNow() }),
        });
        const data = (await res.json()) as PlanResponse & { error?: string };
        if (!res.ok) throw new Error(data.error || "Planning failed.");

        const langId = langRef.current;
        const created: Task[] = data.tasks.map((t) => ({
          id: uid(),
          title: t.title,
          steps: t.steps.map((s) => ({ text: s, done: false })),
          dueAt: t.due_at,
          remindAt: t.remind_at,
          priority: t.priority,
          category: t.category,
          estMinutes: t.est_minutes,
          nudge: t.nudge,
          lang: langId,
          done: false,
          snoozes: 0,
          reminded: false,
          createdAt: new Date().toISOString(),
        }));
        setTasks((prev) => [...created, ...prev]);
        setReply(data.reply);
        if (created.length) prioritize([...created, ...tasksRef.current]);
        setInput("");
        if (data.reply) say("reply", data.reply, langId);

        if (created.length && typeof Notification !== "undefined" && Notification.permission === "default") {
          Notification.requestPermission().catch(() => {});
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Planning failed.");
      } finally {
        setPhase("idle");
      }
    },
    [say, prioritize],
  );

  // ---------- recording ----------
  const transcribe = useCallback(
    async (blob: Blob) => {
      setPhase("transcribing");
      try {
        const form = new FormData();
        form.append("file", blob, "voice");
        form.append("lang", langRef.current);
        const res = await fetch("/api/transcribe", { method: "POST", body: form });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Transcription failed.");
        const transcript = (data.transcript as string).trim();
        if (!transcript) throw new Error("Kuch sunai nahi diya 🙉 — please speak a little louder and try again.");
        setInput(transcript);
        await runPlan(transcript);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Transcription failed.");
        setPhase("idle");
      }
    },
    [runPlan],
  );

  const stopRecording = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }, []);

  const startRecording = useCallback(async () => {
    setError("");
    stopSpeaking();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find(
        (m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m),
      );
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        if (blob.size < 1500) {
          setError("Recording was too short. Hold on a bit longer!");
          setPhase("idle");
          return;
        }
        transcribe(blob);
      };
      recorderRef.current = rec;
      rec.start();
      setPhase("recording");
      setSeconds(0);
      const started = Date.now();
      timerRef.current = setInterval(() => {
        const s = Math.floor((Date.now() - started) / 1000);
        setSeconds(s);
        if (s >= MAX_SECONDS) stopRecording();
      }, 250);
    } catch {
      setError("Mic access nahi mila. Please allow microphone permission, or type your tasks below.");
      setPhase("idle");
    }
  }, [stopRecording, transcribe]);

  // ---------- task actions ----------
  const update = (id: string, fn: (t: Task) => Task) => setTasks((prev) => prev.map((t) => (t.id === id ? fn(t) : t)));

  const snooze = (id: string, until: string) =>
    update(id, (t) => ({ ...t, remindAt: until, reminded: false, snoozes: t.snoozes + 1 }));

  const dismissToast = (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id));

  const sorted = [...tasks].sort(sortTasks);
  const pending = tasks.filter((t) => !t.done).length;
  const done = tasks.length - pending;
  const snoozes = tasks.reduce((n, t) => n + t.snoozes, 0);
  const busy = phase === "transcribing" || phase === "planning";
  const foreignCount = tasks.filter((t) => !t.done && t.lang !== lang).length;

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-24 pt-6 sm:px-6 sm:pt-10">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight sm:text-3xl">
            Kal Kar <span className="text-saffron">Denge</span> <span className="align-middle text-xl">😅</span>
          </h1>
          <p className="text-sm text-muted">Bol do. Baaki hum kar denge.</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-muted">🗣️ Language</span>
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as LangId)}
            className="rounded-xl border border-line bg-card px-3 py-2 text-cream outline-none focus:border-saffron"
          >
            {LANGS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
                {l.label !== l.english ? ` · ${l.english}` : ""}
              </option>
            ))}
          </select>
        </label>
      </header>

      {/* Capture card */}
      <section className="mt-6 rounded-3xl border border-line bg-card/80 p-5 shadow-2xl shadow-black/30 backdrop-blur sm:p-7">
        <div className="flex flex-col items-center text-center">
          <button
            onClick={phase === "recording" ? stopRecording : startRecording}
            disabled={busy}
            aria-label={phase === "recording" ? "Stop recording" : "Start recording"}
            className={`relative isolate grid h-24 w-24 place-items-center rounded-full text-4xl shadow-lg transition sm:h-28 sm:w-28 ${
              phase === "recording"
                ? "pulse-ring bg-chili text-white"
                : busy
                  ? "cursor-wait bg-card-2 text-muted"
                  : "bg-saffron text-ink hover:scale-105 hover:bg-saffron-2 active:scale-95"
            }`}
          >
            {phase === "recording" ? "■" : busy ? <Spinner /> : "🎙️"}
          </button>

          <p className="mt-4 min-h-6 text-sm font-medium">
            {phase === "recording" && (
              <span className="text-chili">
                Sun raha hoon… {seconds}s / {MAX_SECONDS}s · tap to stop
              </span>
            )}
            {phase === "transcribing" && <span className="text-saffron-2">Samajh raha hoon… (Saaras)</span>}
            {phase === "planning" && <span className="text-saffron-2">Plan bana raha hoon… (Sarvam 105B)</span>}
            {phase === "idle" && (
              <span className="text-muted">Tap the mic and dump everything on your mind — {L.english} chalega.</span>
            )}
          </p>
        </div>

        <div className="mt-5">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) runPlan(input);
            }}
            placeholder={`…ya type karo. e.g. "${L.example}"`}
            rows={3}
            maxLength={2000}
            disabled={busy || phase === "recording"}
            className="w-full resize-none rounded-2xl border border-line bg-ink/60 px-4 py-3 text-sm text-cream outline-none placeholder:text-muted/60 focus:border-saffron disabled:opacity-60"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <button
              onClick={() => setInput(L.example)}
              disabled={busy}
              className="text-xs text-muted underline-offset-2 hover:text-saffron-2 hover:underline"
            >
              ✨ Try an example
            </button>
            <button
              onClick={() => runPlan(input)}
              disabled={busy || !input.trim()}
              className="rounded-full bg-cream px-5 py-2 text-sm font-semibold text-ink transition hover:bg-saffron-2 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Plan banao ⚡
            </button>
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-xl border border-chili/30 bg-chili/10 px-4 py-3 text-sm text-chili">{error}</p>
        )}

        {reply && !error && (
          <div className="slide-up mt-4 flex items-start gap-3 rounded-2xl border border-saffron/25 bg-saffron/5 px-4 py-3">
            <span className="text-xl">🤖</span>
            <p className="flex-1 text-sm leading-relaxed">{reply}</p>
            <button
              onClick={() => say("reply", reply, lang)}
              className="shrink-0 rounded-full border border-line px-2.5 py-1 text-xs hover:border-saffron/50"
              aria-label="Play reply"
            >
              {speakingId === "reply" ? (
                <span className="eq text-saffron">
                  <span />
                  <span />
                  <span />
                  <span />
                </span>
              ) : (
                "🔊"
              )}
            </button>
          </div>
        )}
      </section>

      {/* Stats */}
      {tasks.length > 0 && (
        <section className="mt-6 grid grid-cols-3 gap-3 text-center">
          <Stat label="Pending" value={pending} />
          <Stat label="Done" value={done} accent="text-leaf" />
          <Stat label="'Kal kar denge' count" value={snoozes} accent="text-saffron-2" />
        </section>
      )}

      {/* Tasks */}
      <section className="mt-6">
        {tasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line px-6 py-10 text-center text-sm text-muted">
            No tasks yet. Bolo kya pending hai — bill, assignment, gym, mummy ko call… 📞
          </div>
        ) : (
          <>
            {/* Translate banner */}
            {foreignCount > 0 && (
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-400/30 bg-sky-400/5 px-4 py-3 text-sm">
                <span>
                  🌐 {foreignCount} task{foreignCount > 1 ? "s are" : " is"} in another language.
                </span>
                <button
                  onClick={translateTasks}
                  disabled={translating}
                  className="rounded-full bg-sky-300 px-4 py-1.5 text-xs font-semibold text-ink hover:bg-sky-200 disabled:opacity-50"
                >
                  {translating ? "Translating…" : `Translate to ${L.label}`}
                </button>
              </div>
            )}

            {/* Toolbar */}
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <button
                onClick={whatNow}
                disabled={pending === 0}
                className="rounded-full bg-saffron px-4 py-2 text-sm font-bold text-ink shadow-lg shadow-saffron/20 transition hover:bg-saffron-2 disabled:opacity-40"
              >
                🎯 Abhi kya karun?
              </button>
              <div className="flex rounded-full border border-line bg-card p-0.5 text-xs">
                {(["list", "matrix"] as const).map((v) => (
                  <button
                    key={v}
                    onClick={() => setView(v)}
                    className={`rounded-full px-3 py-1.5 font-medium transition ${
                      view === v ? "bg-cream text-ink" : "text-muted hover:text-cream"
                    }`}
                  >
                    {v === "list" ? "☰ List" : "▦ Priority matrix"}
                  </button>
                ))}
              </div>
              <button
                onClick={() => prioritize()}
                disabled={prismBusy || pending === 0}
                className="ml-auto text-xs text-muted hover:text-saffron-2 disabled:opacity-60"
                title="Re-score urgency and importance with Sarvam Prism"
              >
                {prismBusy ? "🎯 Prism is thinking…" : "🎯 Re-prioritize"}
              </button>
              {done > 0 && (
                <button
                  onClick={() => setTasks((prev) => prev.filter((t) => !t.done))}
                  className="text-xs text-muted hover:text-chili"
                >
                  Clear done
                </button>
              )}
            </div>

            {view === "matrix" ? (
              <Matrix
                tasks={sorted}
                onDone={(id) => update(id, (x) => ({ ...x, done: true }))}
                onOpen={(id) => {
                  setView("list");
                  setFocusId(id);
                  setTimeout(() => document.getElementById(`task-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 60);
                  setTimeout(() => setFocusId((cur) => (cur === id ? null : cur)), 5000);
                }}
              />
            ) : (
            <ul className="space-y-3">
              {sorted.map((t) => (
                <TaskCard
                  key={t.id}
                  task={t}
                  speaking={speakingId === t.id}
                  highlight={focusId === t.id}
                  onToggleStep={(i) =>
                    update(t.id, (x) => {
                      const steps = x.steps.map((s, j) => (j === i ? { ...s, done: !s.done } : s));
                      return { ...x, steps, done: steps.length > 0 && steps.every((s) => s.done) ? true : x.done };
                    })
                  }
                  onDone={() => update(t.id, (x) => ({ ...x, done: !x.done }))}
                  onSnooze={() => snooze(t.id, tomorrowMorning())}
                  onDelete={() => setTasks((prev) => prev.filter((x) => x.id !== t.id))}
                  onSpeak={() => say(t.id, t.nudge || t.title, t.lang)}
                />
              ))}
            </ul>
            )}
          </>
        )}
      </section>

      <footer className="mt-12 text-center text-xs text-muted">
        Powered by <span className="text-cream">Sarvam AI</span> · Saaras (speech) · Sarvam 105B (planning) · Prism
        (priorities) · Mayura (translation) · Bulbul (voice)
      </footer>

      {/* Reminder toasts */}
      <div className="fixed inset-x-0 bottom-4 z-50 mx-auto flex w-full max-w-md flex-col gap-2 px-4">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className="slide-up rounded-2xl border border-saffron/40 bg-card-2 p-4 shadow-2xl shadow-black/50"
            role="alert"
          >
            <p className="text-xs font-semibold uppercase tracking-wider text-saffron">⏰ Nudge time</p>
            <p className="mt-1 font-semibold">{toast.title}</p>
            {toast.nudge && <p className="mt-1 text-sm italic text-saffron-2">“{toast.nudge}”</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => {
                  update(toast.taskId, (x) => ({ ...x, done: true }));
                  dismissToast(toast.id);
                }}
                className="rounded-full bg-leaf px-3 py-1.5 text-xs font-semibold text-ink"
              >
                ✅ Ho gaya
              </button>
              <button
                onClick={() => {
                  snooze(toast.taskId, new Date(Date.now() + 10 * 60_000).toISOString());
                  dismissToast(toast.id);
                }}
                className="rounded-full border border-line px-3 py-1.5 text-xs"
              >
                10 min baad
              </button>
              <button
                onClick={() => {
                  snooze(toast.taskId, tomorrowMorning());
                  dismissToast(toast.id);
                }}
                className="rounded-full border border-line px-3 py-1.5 text-xs"
              >
                😅 Kal kar denge
              </button>
              <button onClick={() => dismissToast(toast.id)} className="ml-auto px-2 text-xs text-muted">
                ✕
              </button>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}

function Stat({ label, value, accent = "text-cream" }: { label: string; value: number; accent?: string }) {
  return (
    <div className="rounded-2xl border border-line bg-card px-3 py-3">
      <div className={`text-2xl font-black ${accent}`}>{value}</div>
      <div className="mt-0.5 text-[11px] uppercase tracking-wider text-muted">{label}</div>
    </div>
  );
}

function Spinner() {
  return <span className="h-8 w-8 animate-spin rounded-full border-4 border-muted/30 border-t-saffron" />;
}
