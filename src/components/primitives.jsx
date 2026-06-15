import { C, } from "../constants";
import { sColor, qualColor, evalIcon } from "../utils";

// ─────────────────────────────────────────────────────────────────────────────
// ScoreRing — animated circular score gauge
// ─────────────────────────────────────────────────────────────────────────────
export function ScoreRing({ score, size = 152 }) {
  const cx     = size / 2;
  const R      = size / 2 - 13;
  const circ   = 2 * Math.PI * R;
  const col    = sColor(score);
  const filled = (score / 100) * circ * .75;
  return (
    <svg width={size} height={size}>
      {/* Track */}
      <circle cx={cx} cy={cx} r={R} fill="none" stroke={C.hint} strokeWidth={10}
        strokeDasharray={`${circ * .75} ${circ * .25}`} strokeLinecap="round"
        transform={`rotate(135 ${cx} ${cx})`}/>
      {/* Fill */}
      <circle cx={cx} cy={cx} r={R} fill="none" stroke={col} strokeWidth={10}
        strokeDasharray={`${filled} ${circ - filled}`} strokeLinecap="round"
        transform={`rotate(135 ${cx} ${cx})`}
        style={{ filter: `drop-shadow(0 0 10px ${col})`, transition: "stroke-dasharray 1.2s ease" }}/>
      <text x={cx} y={cx - 6}  textAnchor="middle" fill={col}    fontSize={38} fontWeight={700} fontFamily="'SF Mono','Fira Code',monospace">{score}</text>
      <text x={cx} y={cx + 14} textAnchor="middle" fill={C.muted} fontSize={11} fontFamily="system-ui">睡眠评分</text>
    </svg>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// DarkTip — dark-themed recharts custom tooltip
// ─────────────────────────────────────────────────────────────────────────────
export function DarkTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 8, padding: "9px 13px", fontSize: 12 }}>
      <div style={{ color: C.muted, marginBottom: 5, fontWeight: 600 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color, marginBottom: 2 }}>
          {p.name}: <b>{typeof p.value === "number" ? p.value.toFixed(1) : p.value}</b>
        </div>
      ))}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Pill — metric card used in the overview grid
// ─────────────────────────────────────────────────────────────────────────────
export function Pill({ label, val, color = C.teal, unit = "" }) {
  return (
    <div style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 10, padding: "11px 14px" }}>
      <div style={{ fontSize: 10, color: C.muted, marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 700, color, fontFamily: "'SF Mono','Fira Code',monospace", lineHeight: 1 }}>
        {val}<span style={{ fontSize: 10, fontWeight: 400, color: C.muted, marginLeft: 3 }}>{unit}</span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// EvalBadge — single row in the evaluation section
// ─────────────────────────────────────────────────────────────────────────────
export function EvalBadge({ label, value }) {
  const col  = qualColor(value);
  const icon = evalIcon(value);
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "9px 0", borderBottom: `0.5px solid ${C.hint}` }}>
      <span style={{
        width: 18, height: 18, borderRadius: 5,
        background: col + "22", border: `0.5px solid ${col}`,
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: 10, color: col, flexShrink: 0, marginTop: 1,
      }}>{icon}</span>
      <div>
        <div style={{ fontSize: 11, color: C.muted, marginBottom: 2 }}>{label}</div>
        <div style={{ fontSize: 12, color: C.text, lineHeight: 1.5 }}>{value || "—"}</div>
      </div>
    </div>
  );
}
