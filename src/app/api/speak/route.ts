// Text -> voice nudge, using Sarvam Bulbul (text-to-speech).
import { handle, MODELS, sarvamJson, SarvamError } from "@/lib/sarvam";
import { rateLimit } from "@/lib/ratelimit";
import { getLang } from "@/lib/languages";


const MAX_CHARS = 500;
const cache = new Map<string, Buffer>(); // per-instance cache saves credits on repeats

interface TtsResponse {
  audios: string[];
}

export const POST = handle(async (req) => {
  const { text, lang, voice } = (await req.json()) as { text?: string; lang?: string; voice?: string };
  const clean = (text ?? "").trim().slice(0, MAX_CHARS);
  if (!clean) throw new SarvamError("Nothing to speak.", 400);

  const language = getLang(lang);
  const speaker = voice === "male" ? "shubh" : "ritu";
  const key = `${language.code}|${speaker}|${clean}`;

  let audio = cache.get(key);
  if (!audio) {
    rateLimit(req, "tts", 40, 10 * 60_000);

    // Roman-script Hinglish sounds far more natural once converted to Devanagari
    // (Sarvam Transliterate), so Bulbul pronounces Hindi words like a native speaker.
    let spoken = clean;
    if (language.id === "hinglish" && /[a-z]/i.test(clean)) {
      try {
        const t = await sarvamJson<{ transliterated_text: string }>("/transliterate", {
          input: clean,
          source_language_code: "en-IN",
          target_language_code: "hi-IN",
        });
        spoken = t.transliterated_text || clean;
      } catch {
        spoken = clean; // fall back to the original text
      }
    }

    const data = await sarvamJson<TtsResponse>("/text-to-speech", {
      model: MODELS.tts,
      text: spoken,
      language_code: language.code,
      speaker,
      pace: 1.05,
      output_audio_codec: "mp3",
    });
    const b64 = data.audios?.[0];
    if (!b64) throw new SarvamError("No audio returned by Bulbul.", 502);
    audio = Buffer.from(b64, "base64");
    if (cache.size > 300) cache.clear();
    cache.set(key, audio);
  }

  return new Response(new Uint8Array(audio), {
    headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=86400" },
  });
});
