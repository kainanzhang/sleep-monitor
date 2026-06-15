import { C } from "../constants";
import { ahiSev, sColor } from "../utils";
import {
  LineChart, Line, BarChart, Bar,
  XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine,
} from "recharts";
import { DarkTip } from "../components/primitives";

// ─────────────────────────────────────────────────────────────────────────────
// HistoryTab — 14-day trend charts
//
// BUG FIX: original bar config used `b.r` (never defined) to gate stackId/radius.
// Bars are now explicitly configured with `stack` and `topRadius` booleans.
// ─────────────────────────────────────────────────────────────────────────────
export default function HistoryTab({ histChart, a30s, a30eff, a30ahi, today, a7s }) {
  const summaryCards = [
    { l: "14日均评分", v: a30s,   u: "分",    c: sColor(a30s)                              },
    { l: "14日均效率", v: a30eff, u: "%",     c: C.teal                                    },
    { l: "14日均AHI",  v: a30ahi, u: "次/时", c: ahiSev(parseFloat(a30ahi)).color          },
    { l: "今日 vs 7日均", v: (today.score - a7s > 0 ? "+" : "") + (today.score - a7s), u: "分", c: today.score >= a7s ? C.green : C.amber },
  ];

  const charts = [
    {
      title: "综合评分 & 睡眠效率趋势",
      type: "line",
      lines: [
        { k: "score",           n: "评分",  c: C.teal  },
        { k: "sleepEfficiency", n: "效率%", c: C.green, dash: "4 3" },
      ],
      h: 170,
    },
    {
      title: "睡眠结构 — 深睡/REM/浅睡（分钟）",
      type: "bar",
      // BUG FIX: added explicit `stack` and `topRadius` flags instead of relying on undefined `b.r`
      bars: [
        { k: "deep",  n: "深睡", c: C.purple,                  stack: true, topRadius: false },
        { k: "rem",   n: "REM",  c: C.blue,                    stack: true, topRadius: false },
        { k: "light", n: "浅睡", c: "rgba(0,223,200,.45)",      stack: true, topRadius: true  },
      ],
      h: 170,
    },
    {
      title: "AHI 呼吸紊乱指数 14天趋势",
      type: "line",
      lines: [{ k: "ahi", n: "AHI", c: C.amber }],
      refs:  [{ y: 5, c: C.green }, { y: 15, c: C.red }],
      domain: [0, 20],
      h: 150,
    },
    {
      title: "睡眠中呼吸 & 心率均值（14天）",
      type: "line",
      lines: [
        { k: "breath", n: "呼吸(次/分)", c: C.teal  },
        { k: "heart",  n: "心率(次/分)", c: C.green },
      ],
      h: 160,
    },
    {
      title: "睡眠效率趋势",
      type: "line",
      lines: [{ k: "sleepEfficiency", n: "效率%", c: C.green }],
      h: 130,
    },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

      {/* Summary cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10 }}>
        {summaryCards.map(({ l, v, u, c }) => (
          <div key={l} style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 10, padding: "11px 14px" }}>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 4 }}>{l}</div>
            <div style={{ fontSize: 19, fontWeight: 700, color: c, fontFamily: "monospace" }}>
              {v}<span style={{ fontSize: 10, color: C.muted, marginLeft: 3 }}>{u}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Chart panels */}
      {charts.map(({ title, type, lines, bars, refs, domain, h }) => (
        <div key={title} style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 14, padding: "18px 20px" }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{title}</div>
          <ResponsiveContainer width="100%" height={h}>
            {type === "bar" ? (
              <BarChart data={histChart} margin={{ top: 4, right: 8, left: -22, bottom: 0 }} barSize={7}>
                <CartesianGrid stroke={C.hint} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: C.muted, fontSize: 9 }} tickLine={false} interval={5} />
                <YAxis tick={{ fill: C.muted, fontSize: 9 }} tickLine={false} />
                <Tooltip content={<DarkTip />} />
                {bars.map(b => (
                  <Bar
                    key={b.k}
                    dataKey={b.k}
                    name={b.n}
                    stackId={b.stack ? "s" : undefined}
                    fill={b.c}
                    radius={b.topRadius ? [3, 3, 0, 0] : undefined}
                  />
                ))}
              </BarChart>
            ) : (
              <LineChart data={histChart} margin={{ top: 4, right: 8, left: -22, bottom: 0 }}>
                <CartesianGrid stroke={C.hint} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: C.muted, fontSize: 9 }} tickLine={false} interval={5} />
                <YAxis tick={{ fill: C.muted, fontSize: 9 }} tickLine={false} domain={domain || ["auto", "auto"]} />
                <Tooltip content={<DarkTip />} />
                {refs?.map(ref => (
                  <ReferenceLine key={ref.y} y={ref.y} stroke={ref.c} strokeDasharray="4 3" strokeOpacity={.5} />
                ))}
                {lines.map(l => (
                  <Line key={l.k} type="monotone" dataKey={l.k} name={l.n} stroke={l.c} strokeWidth={1.5} dot={false} strokeDasharray={l.dash} />
                ))}
              </LineChart>
            )}
          </ResponsiveContainer>
        </div>
      ))}
    </div>
  );
}
