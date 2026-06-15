import { C } from "../constants";
import { toHM, pct, safeTime } from "../utils";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import Hypnogram        from "../components/Hypnogram";
import EyeMovementPanel from "../components/EyeMovementPanel";
import { DarkTip, EvalBadge } from "../components/primitives";

// ─────────────────────────────────────────────────────────────────────────────
// TodayTab — hypnogram, waveforms, evaluation, activity
// ─────────────────────────────────────────────────────────────────────────────
export default function TodayTab({ today, version, breathChart, heartChart, getMin }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

      {/* ── Hypnogram ──────────────────────────────────────────────────── */}
      <div style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 14, padding: "18px 20px" }}>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>睡眠分期记录 &amp; 告警时间轴</div>
        <div style={{ fontSize: 11, color: C.muted, marginBottom: 14 }}>
          {safeTime(today.getBedIdx)} → {safeTime(today.leaveBedIdx)} · 在床 {toHM(+today.onBedTime)} · 睡眠 {toHM(+today.sleepTotalTime)}
        </div>
        {/* BUG FIX: pass today.alarmEvents instead of hardcoded [] */}
        <Hypnogram
          segs={today.statisticalData || []}
          getBedIdx={safeTime(today.getBedIdx) || "22:00"}
          leaveBedIdx={safeTime(today.leaveBedIdx) || "06:00"}
          events={today.alarmEvents || []}
        />
      </div>

      {/* ── v2.1 Eye Movement Cycles ───────────────────────────────────── */}
      {version === "2.1" && (
        <EyeMovementPanel eyeMovementVo={today.eyeMovementVo} eyeMovementCycles={today.eyeMovementCycles} />
      )}

      {/* ── Breath + Heart waveforms ───────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        {[
          {
            title: "整晚呼吸率", data: breathChart, color: C.teal,   name: "呼吸", gid: "gb",
            label: `最低 ${today.breathRateVo?.min} · 均值 ${today.breathRateVo?.avg} · 最高 ${today.breathRateVo?.max} 次/分 · ${today.breathRateVo?.avgLabel}`,
          },
          {
            title: "整晚心率",    data: heartChart,  color: C.green, name: "心率", gid: "gh",
            label: `最低 ${today.heartRateVo?.min} · 均值 ${today.heartRateVo?.avg} · 最高 ${today.heartRateVo?.max} 次/分 · ${today.heartRateVo?.avgLabel}`,
          },
        ].map(({ title, data, color, name, label, gid }) => (
          <div key={gid} style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 14, padding: "16px 18px" }}>
            <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 2 }}>{title}</div>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 10, lineHeight: 1.6 }}>{label}</div>
            <ResponsiveContainer width="100%" height={130}>
              <AreaChart data={data} margin={{ top: 4, right: 4, left: -26, bottom: 0 }}>
                <defs>
                  <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor={color} stopOpacity={.3} />
                    <stop offset="95%" stopColor={color} stopOpacity={0}  />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={C.hint} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="t" tick={{ fill: C.muted, fontSize: 8 }} tickLine={false} interval={24} />
                <YAxis tick={{ fill: C.muted, fontSize: 8 }} tickLine={false} domain={["auto", "auto"]} />
                <Tooltip content={<DarkTip />} />
                <Area type="monotone" dataKey="v" name={name} stroke={color} fill={`url(#${gid})`} strokeWidth={1.2} dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ))}
      </div>

      {/* ── Evaluation + Activity ──────────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>

        {/* Evaluation */}
        <div style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 14, padding: "18px 20px" }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>系统评估</div>
          {[
            ["深睡占比", today.evaluation?.sleepDeepRatioEvaluation],
            ["夜间离床", today.evaluation?.sleepLeaveBedEvaluation],
            ["就寝时间", today.evaluation?.sleepStartTimeEvaluation],
            ["睡眠时长", today.evaluation?.sleepDurationEvaluation],
            ["AHI 指标", today.evaluation?.sleepAHIEvaluation],
            ["AHI 合格", today.evaluation?.ahiUnqualifiedEvaluation],
          ].map(([l, v]) => <EvalBadge key={l} label={l} value={v} />)}

          {today.evaluation?.unqualifiedEvaluation && (
            <div style={{ marginTop: 12, padding: "10px 14px", background: C.amberF, border: `0.5px solid ${C.amber}44`, borderRadius: 9, fontSize: 12, color: C.amber }}>
              ⚠ {today.evaluation.unqualifiedEvaluation}
            </div>
          )}
        </div>

        {/* Analysis + Activity */}
        <div style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 14, padding: "18px 20px" }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>综合分析 (sleepAnalysisEvaluation)</div>
          <div style={{ fontSize: 12, color: C.muted, lineHeight: 1.85, marginBottom: 16 }}>{today.evaluation?.sleepAnalysisEvaluation}</div>

          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10, paddingTop: 12, borderTop: `0.5px solid ${C.hint}` }}>日间活动 (userActivity)</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 7 }}>
            {[
              ["步数",     (today.userActivity?.stepNumber || 0) + " 步",                         C.teal  ],
              ["行走时长", (today.userActivity?.walkDuration   || "--").slice(0, 5),               C.green ],
              ["行走占比", today.userActivity?.walkDurationRatio || "--",                          C.green ],
              ["步行速度", (today.userActivity?.speed           || "--") + " m/min",               C.blue  ],
              ["静态时长", (today.userActivity?.staticDuration  || "--").slice(0, 5),              C.muted ],
              ["进出次数", (today.userActivity?.entryRoomCount  || 0) + " 次",                     C.amber ],
            ].map(([l, v, c]) => (
              <div key={l} style={{ background: C.surface, borderRadius: 7, padding: "7px 10px" }}>
                <div style={{ fontSize: 10, color: C.muted }}>{l}</div>
                <div style={{ fontSize: 13, fontWeight: 700, color: c, fontFamily: "monospace" }}>{v}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
