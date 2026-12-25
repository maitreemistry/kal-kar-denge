// Server-only helpers for calling Sarvam AI APIs.
// Docs: https://docs.sarvam.ai

export const SARVAM_BASE = "https://api.sarvam.ai";

export const MODELS = {
  stt: "saaras:v4",
  chat: "sarvam-105b",
  tts: "bulbul:v3",
} as const;

export class SarvamError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

function getKey(): string {
  const key = process.env.SARVAM_API_KEY;
  if (!key) {
    throw new SarvamError(
      "Server is missing SARVAM_API_KEY. Add it to .env.local (see README).",
      500,
    );
  }
  return key;
}

function friendly(status: number, raw: string): string {
  switch (status) {
    case 401:
    case 403:
      return "Sarvam API key is invalid. Check SARVAM_API_KEY.";
    case 402:
      return "Sarvam credits are over. Top up on the Sarvam dashboard.";
    case 429:
      return "Too many requests to Sarvam right now. Thoda ruk ke try karo.";
    case 502:
    case 503:
    case 504:
      return "Sarvam is busy right now. Please try again in a moment.";
    default:
      return `Sarvam API error (${status}): ${raw.slice(0, 300)}`;
  }
}

export async function sarvamFetch(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("api-subscription-key", getKey());
  const res = await fetch(`${SARVAM_BASE}${path}`, { ...init, headers, cache: "no-store" });
  if (!res.ok) {
    let raw = "";
    try {
      const j = await res.json();
      raw = j?.error?.message ?? j?.message ?? j?.detail ?? JSON.stringify(j);
      if (typeof raw !== "string") raw = JSON.stringify(raw);
    } catch {
      raw = await res.text().catch(() => "");
    }
    console.error(`[sarvam] ${path} -> ${res.status}: ${raw}`);
    throw new SarvamError(friendly(res.status, raw), res.status === 400 ? 400 : 502);
  }
  return res;
}

export async function sarvamJson<T>(path: string, body: unknown): Promise<T> {
  const res = await sarvamFetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await res.json()) as T;
}

/** Wrap a route handler so thrown errors become clean JSON responses. */
export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    try {
      return await fn(req);
    } catch (err) {
      if (err instanceof SarvamError) {
        return Response.json({ error: err.message }, { status: err.status });
      }
      console.error(err);
      return Response.json({ error: "Something went wrong. Please try again." }, { status: 500 });
    }
  };
}
