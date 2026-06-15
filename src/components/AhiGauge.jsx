import { C } from "../constants";
import { ahiSev } from "../utils";

// ─────────────────────────────────────────────────────────────────────────────
// AhiGauge — half-circle gauge for the AHI score
// ─────────────────────────────────────────────────────────────────────────────
export default function AhiGauge({ value }) {
  const v = parseFloat(value);
  const { label, color } = ahiSev(v);
  const cx = 70, cy = 62, R = 50, MAX = 25;

  const polar   = (ang, r) => [cx + r * Math.cos(ang * Math.PI / 180), cy + r * Math.sin(ang * Math.PI / 180)];
  const arcPath = (a1, a2, ri, ro) => {
    const [x1, y1] = polar(a1, ro), [x2, y2] = polar(a2, ro);
    const [x3, y3] = polar(a2, ri), [x4, y4] = polar(a1, ri);
    return `M${x1} ${y1} A${ro} ${ro} 0 0 1 ${x2} ${y2} L${x3} ${y3} A${ri} ${ri} 0 0 0 ${x4} ${y4} Z`;
  };

  const toAngle = val => 180 + (Math.min(val, MAX) / MAX) * 180;
  const [nx, ny] = polar(toAngle(v), 38);

  const zones = [
    { a1: 180, a2: 252, col: C.green  },   // normal  ≤ 5
    { a1: 252, a2: 288, col: C.amber  },   // mild    5–15
    { a1: 288, a2: 360, col: C.red    },   // severe  >15
  ];

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
      <svg width={140} height={76}>
        {/* Background arc segments */}
        {zones.map((z, i) => <path key={i} d={arcPath(z.a1, z.a2, 36, 52)} fill={z.col} opacity={.22} />)}
        {/* Filled arc up to current value */}
        <path d={arcPath(180, Math.min(360, toAngle(v)), 36, 52)} fill={color} opacity={.7} />
        {/* Needle */}
        <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={color} strokeWidth={2.5} strokeLinecap="round" style={{ filter: `drop-shadow(0 0 4px ${color})` }} />
        <circle cx={cx} cy={cy} r={4} fill={color} />
        {/* Labels */}
        <text x={cx} y={cy - 9} textAnchor="middle" fontSize={16} fontWeight={700} fill={color} fontFamily="monospace">{v}</text>
        <text x={cx} y={cy + 5} textAnchor="middle" fontSize={9}  fill={C.muted}>次/小时</text>
      </svg>

      {/* Legend */}
      <div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, background: color + "22", border: `0.5px solid ${color}`, borderRadius: 7, padding: "4px 12px", marginBottom: 8 }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: color, boxShadow: `0 0 6px ${color}` }} />
          <span style={{ fontSize: 13, fontWeight: 700, color }}>{label}</span>
        </div>
        <div style={{ fontSize: 11, color: C.muted, lineHeight: 1.8 }}>
          <div style={{ marginBottom: 2 }}>呼吸紊乱指数 (AHI)</div>
          {[["正常 ≤ 5", C.green], ["轻度 5–15", C.amber], ["重度 > 15", C.red]].map(([l, c]) => (
            <div key={l} style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <span style={{ width: 6, height: 6, borderRadius: 1, background: c, opacity: .7 }} />
              <span style={{ color: color === c ? C.text : C.muted }}>{l}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
