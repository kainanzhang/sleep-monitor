import { useState } from "react";
import { C, STAGE_COLOR, STAGE_LABEL, EVENT_COLOR, EVENT_LABEL } from "../constants";
import { toOffset, addMins } from "../utils";

// ─────────────────────────────────────────────────────────────────────────────
// Hypnogram — sleep-stage timeline bar + alarm event markers
//
// Props:
//   segs        – statisticalData[]  { startTime, endTime, status }
//   getBedIdx   – "HH:MM" bed time (timeline origin)
//   leaveBedIdx – "HH:MM" out-of-bed time (timeline end)
//   events      – alarmEvents[]  { ts, eventName, eventType }
//              ↑ BUG FIX: was hardcoded to [] in the original file
// ─────────────────────────────────────────────────────────────────────────────
export default function Hypnogram({ segs, getBedIdx, leaveBedIdx, events = [] }) {
  const [hovered, setHovered] = useState(null);  // index of hovered event marker

  // Timeline origin = getBedIdx (not 20:00).  toOffset handles cross-midnight.
  const origin    = toOffset(getBedIdx);
  const end       = toOffset(leaveBedIdx);
  const totalMins = Math.max(1, end - origin);

  if (totalMins <= 0) {
    return <div style={{ color: C.muted, fontSize: 12, padding: "20px 0", textAlign: "center" }}>-- 时间轴数据不可用 --</div>;
  }

  // De-duplicate very close events (within 4.5 % of total width) so labels don't overlap
  const placed = [];
  (events || []).forEach((ev, idx) => {
    const pos       = ((toOffset(ev.ts) - origin) / totalMins) * 100;
    const tooClose  = placed.some(p => Math.abs(p.pos - pos) < 4.5);
    placed.push({ pos, side: tooClose ? "bot" : "top", ev, idx });
  });

  return (
    <div style={{ overflowX: "auto" }}>

      {/* ── Stage bars + event markers ──────────────────────────────────── */}
      <div style={{ position: "relative", height: 80, minWidth: 440, marginBottom: 4 }}>

        {/* Stage bars, vertically centred in the 80 px container */}
        {segs.map((seg, i) => {
          const start = toOffset(seg.startTime), endOff = toOffset(seg.endTime);
          const left  = Math.max(0, ((start - origin) / totalMins) * 100);
          const width = Math.max(.5, ((endOff - start) / totalMins) * 100);
          const col   = STAGE_COLOR[+seg.status] || C.muted;
          return (
            <div key={i}
              title={`${STAGE_LABEL[+seg.status]} ${seg.startTime}–${seg.endTime}`}
              style={{ position: "absolute", top: 22, height: 36, left: `${left}%`, width: `${width}%`, background: col, opacity: .85, borderRadius: 3, cursor: "default", transition: "opacity .2s" }}
              onMouseEnter={e => e.currentTarget.style.opacity = "1"}
              onMouseLeave={e => e.currentTarget.style.opacity = ".85"}
            />
          );
        })}

        {/* Event markers rendered over the bars */}
        {placed.map(({ pos, side, ev, idx }) => {
          const col   = EVENT_COLOR[ev.eventType] || C.amber;
          const isHov = hovered === idx;
          // Guide line always runs through the stage bar for a cleaner look
          const lineTop    = 22;
          const lineH      = 36;
          const markerTop  = side === "top" ? 2  : 62;
          return (
            <div key={idx}>
              {/* Vertical guide through the bar */}
              <div style={{ position: "absolute", left: `${pos}%`, top: lineTop, width: 1.5, height: lineH, background: col, opacity: .6, transform: "translateX(-50%)", pointerEvents: "none" }} />

              {/* Diamond marker — larger, white rim, persistent glow */}
              <div
                title={`${ev.ts}  ${EVENT_LABEL[ev.eventType] || ev.eventName}`}
                onMouseEnter={() => setHovered(idx)}
                onMouseLeave={() => setHovered(null)}
                style={{
                  position: "absolute", left: `${pos}%`, top: markerTop,
                  transform: "translateX(-50%) rotate(45deg)",
                  width: 12, height: 12,
                  background: isHov ? col : col + "ee",
                  border: "2px solid rgba(255,255,255,0.85)",
                  borderRadius: 2, cursor: "pointer",
                  boxShadow: isHov ? `0 0 10px ${col}` : `0 0 5px ${col}77`,
                  transition: "all .15s", zIndex: 10,
                }}
              />

              {/* Hover tooltip */}
              {isHov && (
                <div style={{
                  position: "absolute", left: `${pos}%`,
                  top: side === "top" ? -32 : 78,
                  transform: "translateX(-50%)",
                  background: C.card, border: `0.5px solid ${col}`, borderRadius: 7,
                  padding: "5px 10px", whiteSpace: "nowrap", zIndex: 20,
                  fontSize: 11, color: col, fontWeight: 600,
                  boxShadow: `0 4px 14px ${col}33`,
                  pointerEvents: "none",
                }}>
                  {ev.ts}&nbsp;&nbsp;{EVENT_LABEL[ev.eventType] || ev.eventName}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ── Time axis ───────────────────────────────────────────────────── */}
      <div style={{ position: "relative", height: 16, minWidth: 440 }}>
        {Array.from({ length: Math.min(Math.ceil(totalMins / 60) + 1, 14) }, (_, h) => {
          const pos = (h * 60 / totalMins) * 100;
          if (pos > 100) return null;
          // Edge-align first/last labels so they don’t get clipped by the container
          const transform = pos <= 1 ? "translateX(0)" : pos >= 99 ? "translateX(-100%)" : "translateX(-50%)";
          return (
            <span key={h} style={{ position: "absolute", left: `${pos}%`, fontSize: 9, color: C.muted, transform, whiteSpace: "nowrap" }}>
              {addMins(getBedIdx, h * 60)}
            </span>
          );
        })}
      </div>

      {/* ── Legend ──────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", gap: 12, marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
        {Object.entries(STAGE_LABEL).map(([k, v]) => (
          <div key={k} style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: STAGE_COLOR[k], display: "inline-block" }} />
            <span style={{ fontSize: 10, color: C.muted }}>{v}</span>
          </div>
        ))}
        {(events || []).length > 0 && (
          <>
            <span style={{ width: 1, height: 12, background: C.border, margin: "0 4px" }} />
            <span style={{ fontSize: 10, color: C.muted }}>告警：</span>
            {[...new Set((events || []).map(e => e.eventType))].map(t => (
              <div key={t} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 9, height: 9, borderRadius: 2, background: EVENT_COLOR[t] || C.amber, transform: "rotate(45deg)", display: "inline-block" }} />
                <span style={{ fontSize: 10, color: EVENT_COLOR[t] || C.amber }}>{EVENT_LABEL[t]}</span>
              </div>
            ))}
          </>
        )}
      </div>

      {/* ── Event timestamp chips ────────────────────────────────────────── */}
      {(events || []).length > 0 && (
        <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 6 }}>
          {events.map((ev, i) => {
            const col = EVENT_COLOR[ev.eventType] || C.amber;
            return (
              <div key={i}
                onMouseEnter={() => setHovered(i)}
                onMouseLeave={() => setHovered(null)}
                style={{
                  display: "flex", alignItems: "center", gap: 5,
                  padding: "4px 10px", borderRadius: 6, cursor: "default",
                  background: hovered === i ? col + "22" : col + "0f",
                  border: `0.5px solid ${hovered === i ? col : col + "55"}`,
                  transition: "all .15s",
                }}>
                <span style={{ width: 6, height: 6, borderRadius: 1, background: col, transform: "rotate(45deg)", flexShrink: 0 }} />
                <span style={{ fontSize: 11, fontFamily: "monospace", color: col, fontWeight: 600 }}>{ev.ts}</span>
                <span style={{ fontSize: 10, color: C.muted }}>{EVENT_LABEL[ev.eventType] || ev.eventName}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
