// Best-effort in-memory rate limiter (per server instance).
// Protects the shared Sarvam credits on the public demo link.

import { SarvamError } from "./sarvam";

const hits = new Map<string, number[]>();

export function rateLimit(req: Request, bucket: string, limit: number, windowMs: number) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "local";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    throw new SarvamError(
      "Bahut tez! You've hit the demo limit. Please wait a few minutes and try again.",
      429,
    );
  }
  recent.push(now);
  hits.set(key, recent);

  // Occasional cleanup so the map doesn't grow forever.
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  }
}
