// Show your tasks in any language, using Sarvam Translate (Mayura) and Transliterate.
// Hinglish <-> Hindi only changes the script, so those go through Transliterate instead.
import { handle, sarvamJson, SarvamError } from "@/lib/sarvam";
import { rateLimit } from "@/lib/ratelimit";
import { getLang } from "@/lib/languages";

const MAX_ITEMS = 15;
const MAX_TEXTS = 10;

interface Item {
  id: string;
  lang: string;
  texts: string[];
}

async function convert(text: string, from: string, to: string): Promise<string> {
  const clean = text.trim().slice(0, 1000);
  if (!clean || from === to) return text;
  const src = getLang(from);
  const dst = getLang(to);

  // Same language, different script.
  if (from === "hinglish" && to === "hi-IN") {
    const r = await sarvamJson<{ transliterated_text: string }>("/transliterate", {
      input: clean,
      source_language_code: "en-IN",
      target_language_code: "hi-IN",
    });
    return r.transliterated_text || text;
  }
  if (from === "hi-IN" && to === "hinglish") {
    const r = await sarvamJson<{ transliterated_text: string }>("/transliterate", {
      input: clean,
      source_language_code: "hi-IN",
      target_language_code: "en-IN",
    });
    return r.transliterated_text || text;
  }

  const r = await sarvamJson<{ translated_text: string }>("/translate", {
    input: clean,
    source_language_code: src.code,
    target_language_code: dst.code,
    model: "mayura:v1",
    mode: to === "hinglish" ? "code-mixed" : "modern-colloquial",
    ...(to === "hinglish" ? { output_script: "roman" } : {}),
  });
  return r.translated_text || text;
}

/** Run promises with limited concurrency to stay under rate limits. */
async function pool<T>(jobs: (() => Promise<T>)[], size = 5): Promise<T[]> {
  const out: T[] = new Array(jobs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, jobs.length) }, async () => {
      while (next < jobs.length) {
        const i = next++;
        out[i] = await jobs[i]();
      }
    }),
  );
  return out;
}

export const POST = handle(async (req) => {
  rateLimit(req, "translate", 15, 10 * 60_000);
  const { items, target } = (await req.json()) as { items?: Item[]; target?: string };
  const list = (items ?? []).slice(0, MAX_ITEMS);
  if (!list.length || !target) throw new SarvamError("Nothing to translate.", 400);
  const to = getLang(target).id;

  const flat = list.flatMap((it) =>
    it.texts.slice(0, MAX_TEXTS).map((text, j) => ({ id: it.id, j, text: String(text ?? ""), from: getLang(it.lang).id })),
  );
  const translated = await pool(flat.map((f) => () => convert(f.text, f.from, to)));

  const byId: Record<string, string[]> = {};
  flat.forEach((f, k) => {
    (byId[f.id] ??= [])[f.j] = translated[k];
  });

  return Response.json({ items: list.map((it) => ({ id: it.id, texts: byId[it.id] ?? it.texts })), target: to });
});
