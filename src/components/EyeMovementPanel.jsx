import { C } from "../constants";

// ─────────────────────────────────────────────────────────────────────────────
// EyeMovementPanel — REM cycle details (v2.1 API only)
// Props: eyeMovementVo, eyeMovementCycles[]
// ─────────────────────────────────────────────────────────────────────────────
export default function EyeMovementPanel({ eyeMovementVo, eyeMovementCycles }) {
  if (!eyeMovementVo || !eyeMovementCycles?.length) return null;

  const summaryPills = [
    { l: "周期数",   v: eyeMovementVo.cycleCount + "次",                          c: C.blue   },
    { l: "总时长",   v: eyeMovementVo.totalDuration + "min",                      c: C.blue   },
    { l: "均时长",   v: eyeMovementVo.avgDuration + "min",                        c: C.teal   },
    { l: "平均强度", v: (eyeMovementVo.avgIntensity * 100).toFixed(0) + "%",      c: C.purple },
  ];

  return (
    <div style={{ background: C.card, border: `0.5px solid ${C.blue}44`, borderRadius: 14, padding: "18px 20px" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
        <div style={{ fontSize: 13, fontWeight: 600 }}>眼动（REM）周期详情</div>
        <span style={{ fontSize: 10, padding: "2px 8px", borderRadius: 5, background: C.blue + "22", border: `0.5px solid ${C.blue}44`, color: C.blue }}>v2.1</span>
        <span style={{ fontSize: 10, color: C.muted }}>首次眼动 {eyeMovementVo.firstCycleTime}</span>
      </div>

      {/* Summary pills */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 14 }}>
        {summaryPills.map(({ l, v, c }) => (
          <div key={l} style={{ background: C.surface, borderRadius: 8, padding: "8px 10px" }}>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 3 }}>{l}</div>
            <div style={{ fontSize: 15, fontWeight: 700, color: c, fontFamily: "monospace" }}>{v}</div>
          </div>
        ))}
      </div>

      {/* Per-cycle bars */}
      <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
        {eyeMovementCycles.map((cyc, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 10, color: C.muted, width: 40, flexShrink: 0 }}>第{cyc.cycleIndex}周期</span>
            <span style={{ fontSize: 10, color: C.blue, fontFamily: "monospace", width: 88, flexShrink: 0 }}>{cyc.startTime}–{cyc.endTime}</span>
            <div style={{ flex: 1, height: 10, background: C.hint, borderRadius: 5, overflow: "hidden" }}>
              <div style={{ width: `${(cyc.durationMin / 60) * 100}%`, height: "100%", background: `linear-gradient(90deg,${C.blue},${C.purple})`, borderRadius: 5 }} />
            </div>
            <span style={{ fontSize: 10, color: C.muted,   width: 36, flexShrink: 0, textAlign: "right" }}>{cyc.durationMin}min</span>
            <span style={{ fontSize: 10, color: C.purple, width: 34, flexShrink: 0, textAlign: "right" }}>{(cyc.intensity * 100).toFixed(0)}%</span>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 10, fontSize: 10, color: C.muted }}>强度 = 毫米波雷达采集的眼球运动信号幅值（仅 v2.1 API 返回）</div>
    </div>
  );
}
