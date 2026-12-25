// Voice brain-dump -> text, using Sarvam Saaras (speech-to-text).
import { handle, MODELS, sarvamFetch, SarvamError } from "@/lib/sarvam";
import { rateLimit } from "@/lib/ratelimit";
import { getLang } from "@/lib/languages";


const MAX_BYTES = 8 * 1024 * 1024;

interface SttResponse {
  transcript: string;
  language_code: string | null;
  language_probability?: number;
}

export const POST = handle(async (req) => {
  rateLimit(req, "stt", 20, 10 * 60_000);

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof Blob) || file.size === 0) {
    throw new SarvamError("No audio received. Please record again.", 400);
  }
  if (file.size > MAX_BYTES) {
    throw new SarvamError("Recording too long. Keep it under 30 seconds.", 400);
  }

  const langParam = String(form.get("lang") ?? "auto");
  const languageCode = langParam === "auto" ? "unknown" : getLang(langParam).code;

  // Normalise the mime type (browsers send e.g. "audio/webm;codecs=opus").
  const mime = (file.type || "audio/webm").split(";")[0];
  const ext = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : mime.includes("wav") ? "wav" : "webm";
  const audio = new Blob([await file.arrayBuffer()], { type: mime });

  const body = new FormData();
  body.append("file", audio, `voice.${ext}`);
  body.append("model", MODELS.stt);
  body.append("mode", "transcribe");
  body.append("language_code", languageCode);

  const res = await sarvamFetch("/speech-to-text", { method: "POST", body });
  const data = (await res.json()) as SttResponse;

  return Response.json({
    transcript: data.transcript ?? "",
    languageCode: data.language_code,
  });
});
