import { useState, useMemo, useEffect } from "react";
import { C } from "../constants";
import { getDashboardSummary } from "../qinglanApi";

// ─────────────────────────────────────────────────────────────────────────────
// Status helpers
// ─────────────────────────────────────────────────────────────────────────────
const STATUS_CFG = {
  normal:  { color: C.green,  bg: C.greenF,  dot: C.green,  label: "正常" },
  warning: { color: C.amber,  bg: C.amberF,  dot: C.amber,  label: "关注" },
  danger:  { color: C.red,    bg: C.redF,    dot: C.red,    label: "异常" },
  offline: { color: C.muted,  bg: C.hint,    dot: C.muted,  label: "无数据" },
};

function deriveStatus(report) {
  if (!report) return "offline";
  const score = Number(report.score) || 0;
  const ahi   = parseFloat(report.ahi) || 0;
  const events = (report.alarmEvents ?? []).length;
  if (score < 50 || ahi >= 15 || events >= 20) return "danger";
  if (score < 65 || ahi >= 5  || events >= 8)  return "warning";
  return "normal";
}

function extractMetrics(report) {
  if (!report) return null;
  const sl    = report.sleepIndexCommonList || [];
  const get   = st => parseInt(sl.find(x => String(x.status) === st)?.value || "0");
  const total = parseInt(report.sleepTotalTime || "0");
  const deep  = get("0");
  return {
    score:    Number(report.score) || 0,
    label:    report.scoreLabel || "—",
    sleepH:   total ? +(total / 60).toFixed(1) : 0,
    deepPct:  total ? Math.round((deep / total) * 100) : 0,
    ahi:      parseFloat(report.ahi) || 0,
    hr:       report.heartRateVo?.avg  ?? 0,
    breath:   report.breathRateVo?.avg ?? 0,
    events:   (report.alarmEvents ?? []).length,
  };
}

function ScoreMini({ score }) {
  const r = 22, cx = 28, cy = 28, sw = 4;
  const circ = 2 * Math.PI * r;
  const pct = Math.min(100, Math.max(0, score));
  const offset = circ * (1 - pct / 100);
  const color = score >= 80 ? C.green : score >= 60 ? C.amber : score > 0 ? C.red : C.muted;
  return (
    <svg width={56} height={56} style={{ flexShrink: 0 }}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={C.border} strokeWidth={sw} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={sw}
        strokeDasharray={circ} strokeDashoffset={offset}
        strokeLinecap="round" transform={`rotate(-90 ${cx} ${cy})`}
        style={{ transition: "stroke-dashoffset .6s ease" }} />
      <text x={cx} y={cy - 2} textAnchor="middle" fill={color}
        fontSize={14} fontWeight={700} fontFamily="monospace">{score || "—"}</text>
      <text x={cx} y={cy + 11} textAnchor="middle" fill={C.muted}
        fontSize={8}>分</text>
    </svg>
  );
}

function MetricRow({ label, value, unit, color }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "3px 0" }}>
      <span style={{ fontSize: 11, color: C.muted }}>{label}</span>
      <span style={{ fontSize: 12, fontWeight: 600, color: color || C.text, fontFamily: "monospace" }}>
        {value}<span style={{ fontSize: 10, color: C.muted, fontWeight: 400, marginLeft: 2 }}>{unit}</span></span>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// UserCard
// ─────────────────────────────────────────────────────────────────────────────
function UserCard({ uid, name, status, metrics, onClick }) {
  const [hover, setHover] = useState(false);
  const st = STATUS_CFG[status] || STATUS_CFG.offline;

  // Display name: use name, fallback to last 8 chars of uid
  const displayName = name && name !== uid ? name : uid.slice(-8);

  return (
    <div
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        background: hover ? C.surface : C.card,
        border: `1px solid ${hover ? st.color + "66" : C.border}`,
        borderRadius: 14,
        padding: "16px 16px 12px",
        cursor: "pointer",
        transition: "all .2s ease",
        transform: hover ? "translateY(-3px)" : "none",
        boxShadow: hover ? `0 8px 24px ${st.color}22` : "none",
        display: "flex", flexDirection: "column", gap: 10,
      }}
    >
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{
          width: 48, height: 48, borderRadius: 12,
          background: st.bg, border: `1px solid ${st.color}44`,
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 22,
        }}>
          {status === "offline" ? "📴" : "🛏️"}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 15, fontWeight: 700, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {displayName}
            </span>
            <span style={{
              fontSize: 10, padding: "2px 7px", borderRadius: 5,
              background: st.bg, border: `1px solid ${st.color}44`,
              color: st.color, fontWeight: 600, flexShrink: 0,
            }}>
              {st.label}
            </span>
          </div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            UID: {uid}
          </div>
        </div>
        {metrics && <ScoreMini score={metrics.score} />}
      </div>

      {/* Metrics grid */}
      {metrics ? (
        <div style={{ background: C.surface, borderRadius: 10, padding: "8px 12px" }}>
          <MetricRow label="睡眠时长" value={metrics.sleepH.toFixed(1)} unit="h"
            color={metrics.sleepH >= 6 ? C.green : metrics.sleepH >= 5 ? C.amber : C.red} />
          <MetricRow label="深睡占比" value={metrics.deepPct} unit="%"
            color={metrics.deepPct >= 20 ? C.green : metrics.deepPct >= 15 ? C.amber : C.red} />
          <MetricRow label="AHI 指数" value={metrics.ahi} unit=""
            color={metrics.ahi < 5 ? C.green : metrics.ahi < 15 ? C.amber : C.red} />
          <MetricRow label="心率" value={metrics.hr} unit="bpm" color={C.teal} />
          <MetricRow label="呼吸频率" value={metrics.breath} unit="次/分" color={C.blue} />
          <MetricRow label="报警事件" value={metrics.events} unit="次"
            color={metrics.events <= 3 ? C.green : metrics.events <= 10 ? C.amber : C.red} />
        </div>
      ) : (
        <div style={{
          background: C.surface, borderRadius: 10, padding: "18px 12px",
          textAlign: "center", color: C.muted, fontSize: 12,
        }}>
          今日暂无睡眠数据
        </div>
      )}

      {/* Footer */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ fontSize: 10, color: C.muted }}>
          点击查看详细报告 →
        </div>
        <div style={{
          width: 8, height: 8, borderRadius: "50%",
          background: st.dot,
          boxShadow: `0 0 6px ${st.dot}`,
          animation: status === "danger" || status === "warning" ? "blink 1.2s infinite" : "none",
        }} />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// UserDashboard — main export
// ─────────────────────────────────────────────────────────────────────────────
export default function UserDashboard({ onSelectUser }) {
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [users, setUsers]     = useState([]);   // [{uid, name, status, metrics}]

  // ── Fetch real data on mount ──────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const summary = await getDashboardSummary();
        if (cancelled) return;
        const parsed = (Array.isArray(summary) ? summary : []).map(item => {
          const status  = deriveStatus(item.report);
          const metrics = extractMetrics(item.report);
          return { uid: item.uid, name: item.name || item.uid, status, metrics };
        });
        setUsers(parsed);
      } catch (e) {
        if (!cancelled) setError(e.message || "加载失败");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // ── Derived ──────────────────────────────────────────────────────────────
  const counts = useMemo(() => ({
    all:     users.length,
    normal:  users.filter(u => u.status === "normal").length,
    warning: users.filter(u => u.status === "warning").length,
    danger:  users.filter(u => u.status === "danger").length,
    offline: users.filter(u => u.status === "offline").length,
  }), [users]);

  const filtered = useMemo(() =>
    filter === "all" ? users : users.filter(u => u.status === filter),
    [filter, users]
  );

  const withScore = users.filter(u => u.metrics);
  const avgScore = withScore.length
    ? Math.round(withScore.reduce((s, u) => s + u.metrics.score, 0) / withScore.length)
    : 0;

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div style={{
      background: C.bg, fontFamily: "system-ui,-apple-system,sans-serif",
      color: C.text, minHeight: "100vh", padding: "24px 28px 48px",
    }}>

      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <div style={{ fontSize: 22, fontWeight: 800, letterSpacing: "-0.5px", display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{
            width: 38, height: 38, borderRadius: 10,
            background: C.tealF, border: `1px solid ${C.teal}`,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 18,
          }}>◎</span>
          多用户睡眠监控面板
        </div>
        <div style={{ fontSize: 12, color: C.muted, marginTop: 6, marginLeft: 50 }}>
          {loading
            ? "正在从清澜 API 加载设备数据…"
            : `实时监测 · ${users.length} 台设备 · 清澜毫米波雷达 · 点击卡片查看详细报告`}
        </div>
      </div>

      {/* Loading banner */}
      {loading && (
        <div style={{
          background: C.tealF, border: `1px solid ${C.teal}44`,
          borderRadius: 10, padding: "14px 18px", marginBottom: 20,
          fontSize: 13, color: C.teal, display: "flex", alignItems: "center", gap: 10,
        }}>
          <span style={{ animation: "spin 1s linear infinite", display: "inline-block", fontSize: 16 }}>◎</span>
          正在获取设备列表及今日睡眠报告…
        </div>
      )}

      {/* Error banner */}
      {error && !loading && (
        <div style={{
          background: C.redF, border: `1px solid ${C.red}44`,
          borderRadius: 10, padding: "14px 18px", marginBottom: 20,
          fontSize: 13, color: C.red,
        }}>
          ✕ 数据加载失败: {error}
          <button onClick={() => window.location.reload()} style={{
            marginLeft: 12, background: C.redF, border: `1px solid ${C.red}`,
            color: C.red, borderRadius: 6, padding: "4px 12px", fontSize: 12,
            cursor: "pointer",
          }}>重试</button>
        </div>
      )}

      {/* Summary stats */}
      {!loading && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginBottom: 24 }}>
          {[
            { label: "总设备数",    value: counts.all,      unit: "台", color: C.teal,  icon: "📡" },
            { label: "平均睡眠评分", value: avgScore,         unit: "分", color: C.blue,  icon: "📊" },
            { label: "需关注",      value: counts.warning + counts.danger, unit: "台", color: C.amber, icon: "⚠️" },
            { label: "异常报警",    value: counts.danger,    unit: "台", color: C.red,   icon: "🚨" },
          ].map(({ label, value, unit, color, icon }) => (
            <div key={label} style={{
              background: C.card, border: `1px solid ${C.border}`,
              borderRadius: 12, padding: "16px 18px",
            }}>
              <div style={{ fontSize: 11, color: C.muted, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
                <span>{icon}</span>{label}
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
                <span style={{ fontSize: 28, fontWeight: 800, color, fontFamily: "monospace" }}>{value}</span>
                <span style={{ fontSize: 12, color: C.muted }}>{unit}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Filter bar */}
      {!loading && users.length > 0 && (
        <div style={{ display: "flex", gap: 8, marginBottom: 20, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, color: C.muted, marginRight: 4 }}>筛选：</span>
          {[
            { k: "all",     l: "全部",   c: C.teal,  n: counts.all },
            { k: "normal",  l: "正常",   c: C.green, n: counts.normal },
            { k: "warning", l: "关注",   c: C.amber, n: counts.warning },
            { k: "danger",  l: "异常",   c: C.red,   n: counts.danger },
            { k: "offline", l: "无数据", c: C.muted, n: counts.offline },
          ].map(({ k, l, c, n }) => (
            <button key={k} onClick={() => setFilter(k)} style={{
              padding: "6px 14px", borderRadius: 8, cursor: "pointer",
              fontSize: 12, fontWeight: filter === k ? 600 : 400,
              background: filter === k ? c + "22" : "transparent",
              border: `1px solid ${filter === k ? c : C.border}`,
              color: filter === k ? c : C.muted,
              transition: "all .15s",
              display: "flex", alignItems: "center", gap: 6,
            }}>
              {l}
              <span style={{
                fontSize: 10, padding: "1px 5px", borderRadius: 4,
                background: filter === k ? c + "33" : C.surface,
                fontWeight: 600,
              }}>{n}</span>
            </button>
          ))}
        </div>
      )}

      {/* User cards grid */}
      {!loading && (
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))",
          gap: 16,
        }}>
          {filtered.map(u => (
            <UserCard key={u.uid} uid={u.uid} name={u.name}
              status={u.status} metrics={u.metrics}
              onClick={() => onSelectUser(u.uid)} />
          ))}
        </div>
      )}

      {/* Empty states */}
      {!loading && !error && users.length === 0 && (
        <div style={{ textAlign: "center", padding: "60px 0", color: C.muted, fontSize: 14 }}>
          未找到任何绑定设备，请在清澜平台绑定毫米波雷达设备后刷新。
        </div>
      )}
      {!loading && filtered.length === 0 && users.length > 0 && (
        <div style={{ textAlign: "center", padding: "60px 0", color: C.muted, fontSize: 14 }}>
          暂无该状态的设备
        </div>
      )}

      {/* Global styles */}
      <style>{`
        @keyframes blink { 0%,49%{opacity:1} 50%,100%{opacity:0} }
        @keyframes spin  { from{transform:rotate(0deg)} to{transform:rotate(360deg)} }
        ::-webkit-scrollbar { width: 3px }
        ::-webkit-scrollbar-thumb { background: ${C.border}; border-radius: 4px }
        ::-webkit-scrollbar-track { background: transparent }
      `}</style>
    </div>
  );
}
