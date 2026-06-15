// ─────────────────────────────────────────────────────────────────────────────
// Pure utility helpers
// ─────────────────────────────────────────────────────────────────────────────
import { C } from "./constants";

// ── Math / formatting ──────────────────────────────────────────────────────
export const avgArr = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;

export const toHM = m => {
  const h = Math.floor(m / 60), mm = m % 60;
  return `${h}h ${mm < 10 ? "0" : ""}${mm}m`;
};

export const pct = (p, t) => t ? `${((p / t) * 100).toFixed(0)}%` : "0%";

// ── Color helpers ──────────────────────────────────────────────────────────
export const sColor      = s => s >= 80 ? C.green : s >= 65 ? C.teal : s >= 50 ? C.amber : C.red;
export const ahiSev      = v => v <= 5 ? { label: "正常", color: C.green } : v <= 15 ? { label: "轻度", color: C.amber } : { label: "重度", color: C.red };
export const qualColor   = s => !s ? C.muted : /合格|良好|正常|优/.test(s) ? C.green : /轻度/.test(s) ? C.amber : C.red;
export const evalIcon    = s => !s ? "—" : /合格|良好|正常|优/.test(s) ? "✓" : /轻度/.test(s) ? "△" : "✕";

// ── Seeded PRNG (deterministic mock data) ─────────────────────────────────
export function mkRng(seed = 98765) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967295; };
}

// ── Timeline helpers ───────────────────────────────────────────────────────

/** Convert "HH:MM" to minutes offset from baseH:00.
 *  Times before baseH are treated as next-day (cross-midnight support). */
export function toOffset(t, baseH = 20) {
  if (!t || typeof t !== "string" || !t.includes(":")) return 0;
  const [h, m] = t.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  const mins = h * 60 + m, base = baseH * 60;
  return mins < base ? mins + 24 * 60 - base : mins - base;
}

/** Add `addM` minutes to an "HH:MM" string, wrapping midnight. */
export function addMins(hhmm, addM) {
  if (!hhmm || typeof hhmm !== "string" || !hhmm.includes(":")) return "--:--";
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "--:--";
  const tot = h * 60 + m + addM;
  let rh = Math.floor(tot / 60), rm = tot % 60;
  if (rm < 0) { rm += 60; rh -= 1; }
  rh = ((rh % 24) + 24) % 24;
  return `${rh < 10 ? "0" : ""}${rh}:${rm < 10 ? "0" : ""}${rm}`;
}

/** Guard against malformed or missing "HH:MM" strings from the API. */
export function safeTime(t) {
  return (!t || typeof t !== "string" || !t.includes(":") || t.split(":").some(p => !Number.isFinite(Number(p))))
    ? "--:--"
    : t;
}

/** Down-sample a waveform array to at most `n` points. */
export function downsample(arr, n = 130) {
  if (arr.length <= n) return arr.map((v, i) => ({ i, v }));
  const step = arr.length / n;
  return Array.from({ length: n }, (_, k) => {
    const idx = Math.round(k * step);
    return { i: idx, v: arr[idx] };
  });
}

// ── API data normalization ─────────────────────────────────────────────────

/** Convert various Qinglan time formats to clean "HH:MM".
 *  Handles:
 *    - "20:00之前" → "20:00"
 *    - "08:00之后" → "08:00"
 *    - "2026-05-07 00:08:27" → "00:08"
 *    - "00:08:27" → "00:08"
 *    - "00:08" → "00:08"
 */
export function toHHMM(t) {
  if (!t || typeof t !== "string") return "--:--";
  // Chinese suffixes: "之前" / "之后"
  const suffixMatch = t.match(/(\d{2}):(\d{2})/);
  if (/之前|之后/.test(t)) {
    return suffixMatch ? `${suffixMatch[1]}:${suffixMatch[2]}` : "--:--";
  }
  // Full datetime "2026-05-07 00:08:27" or "2026-05-07 00:08"
  const dtMatch = t.match(/(\d{2}):(\d{2})(?::\d{2})?$/);
  if (dtMatch) return `${dtMatch[1]}:${dtMatch[2]}`;
  return "--:--";
}

/** Normalize raw Qinglan API report data for UI consumption.
 *  Converts datetime strings to HH:MM and strips invalid values.
 */
export function normalizeReportData(data) {
  if (!data || typeof data !== "object") return data;
  const d = { ...data };

  // Index timestamps
  if (d.getBedIdx)    d.getBedIdx    = toHHMM(d.getBedIdx);
  if (d.sleepStIdx)   d.sleepStIdx   = toHHMM(d.sleepStIdx);
  if (d.sleepEdIdx)   d.sleepEdIdx   = toHHMM(d.sleepEdIdx);
  if (d.leaveBedIdx)  d.leaveBedIdx  = toHHMM(d.leaveBedIdx);

  // Hypnogram segments (statisticalData)
  if (Array.isArray(d.statisticalData)) {
    d.statisticalData = d.statisticalData.map(seg => ({
      ...seg,
      startTime: toHHMM(seg.startTime),
      endTime:   toHHMM(seg.endTime),
    }));
  }

  // Alarm events
  if (Array.isArray(d.alarmEvents)) {
    d.alarmEvents = d.alarmEvents.map(ev => ({
      ...ev,
      ts: toHHMM(ev.ts),
    }));
  }

  // Waveform timestamp axis (if present)
  if (Array.isArray(d.timestamps)) {
    d.timestamps = d.timestamps.map(toHHMM);
  }

  return d;
}
