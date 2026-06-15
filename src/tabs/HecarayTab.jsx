import { useState, useCallback } from "react";
import { C } from "../constants";
import HecaraySleepReport from "../components/HecaraySleepReport";

// ─────────────────────────────────────────────────────────────────────────────
// HecarayTab — Hecaray health report viewer
// ─────────────────────────────────────────────────────────────────────────────

const SUB_TABS = [
  { k: "daily",   l: "日报 (DailyReport)" },
  { k: "period",  l: "周期报告 (Period)" },
  { k: "index",   l: "报告索引 (Index)" },
  { k: "full",    l: "完整报告 (Full)" },
  { k: "control", l: "控制指令 (Control)" },
];

const btnBase = (active, color = C.teal) => ({
  padding: "7px 14px", borderRadius: 8, cursor: "pointer", fontSize: 12,
  fontWeight: active ? 600 : 400,
  background: active ? color + "22" : "transparent",
  border: `0.5px solid ${active ? color : C.border}`,
  color: active ? color : C.muted,
  transition: "all .15s",
});

const inputStyle = {
  width: "100%", background: C.surface, border: `0.5px solid ${C.border}`,
  borderRadius: 7, padding: "7px 9px", fontSize: 12, color: C.text,
  outline: "none", boxSizing: "border-box",
};

const cardStyle = {
  background: C.card, border: `0.5px solid ${C.border}`,
  borderRadius: 12, padding: "14px 16px",
};

// Safely render any value
function JsonValue({ value, depth = 0 }) {
  if (value === null || value === undefined) return <span style={{ color: C.muted }}>—</span>;
  if (typeof value === "boolean") return <span style={{ color: C.amber }}>{value ? "true" : "false"}</span>;
  if (typeof value === "number") return <span style={{ color: C.teal, fontFamily: "monospace" }}>{value}</span>;
  if (typeof value === "string") return <span style={{ color: C.text }}>{value}</span>;
  if (Array.isArray(value)) {
    if (value.length === 0) return <span style={{ color: C.muted }}>[]</span>;
    // If array of primitives, inline
    if (value.every(v => typeof v !== "object" || v === null)) {
      return <span style={{ color: C.text }}>{value.join(", ")}</span>;
    }
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
        {value.map((item, i) => (
          <div key={i} style={{ background: C.surface, borderRadius: 7, padding: "8px 10px", borderLeft: `2px solid ${C.teal}44` }}>
            <div style={{ fontSize: 9, color: C.muted, marginBottom: 4 }}>#{i + 1}</div>
            <JsonValue value={item} depth={depth + 1} />
          </div>
        ))}
      </div>
    );
  }
  if (typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.length === 0) return <span style={{ color: C.muted }}>{"{}"}</span>;
    return (
      <div style={{ display: "grid", gridTemplateColumns: depth === 0 ? "repeat(2,1fr)" : "1fr", gap: 6 }}>
        {entries.map(([k, v]) => (
          <div key={k} style={{ background: C.surface, borderRadius: 7, padding: "7px 10px" }}>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 3 }}>{k}</div>
            <div style={{ fontSize: 12 }}>
              <JsonValue value={v} depth={depth + 1} />
            </div>
          </div>
        ))}
      </div>
    );
  }
  return <span>{String(value)}</span>;
}

// Extract displayable top-level metrics from a flat object
function MetricsGrid({ data, title }) {
  if (!data || typeof data !== "object") return null;
  const entries = Object.entries(data).filter(
    ([, v]) => typeof v === "string" || typeof v === "number" || typeof v === "boolean"
  );
  if (entries.length === 0) return null;

  const colorFor = (k) => {
    if (/score|评分/i.test(k)) return C.teal;
    if (/duration|时长|time/i.test(k)) return C.blue;
    if (/rate|率|avg|mean/i.test(k)) return C.green;
    if (/count|次数|num/i.test(k)) return C.amber;
    if (/min|最低/i.test(k)) return C.purple;
    if (/max|最高/i.test(k)) return C.red;
    return C.text;
  };

  return (
    <div style={{ ...cardStyle }}>
      {title && <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 10 }}>{title}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
        {entries.map(([k, v]) => (
          <div key={k} style={{ background: C.surface, borderRadius: 7, padding: "7px 10px" }}>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 2 }}>{k}</div>
            <div style={{ fontSize: 13, fontWeight: 700, color: colorFor(k), fontFamily: "monospace" }}>
              {typeof v === "boolean" ? (v ? "是" : "否") : String(v)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function HecarayTab() {
  // ── Config ────────────────────────────────────────────────────────────────
  const [deviceId,  setDeviceId]  = useState("41982104");
  const [db,        setDb]        = useState("x2_prod");
  const [date,      setDate]      = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  });
  const [startDate, setStartDate] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 7);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  });
  const [endDate,   setEndDate]   = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  });
  const [target,    setTarget]    = useState("strapdmo");
  const [controlCmd, setControlCmd] = useState("");

  // ── State ─────────────────────────────────────────────────────────────────
  const [subTab,    setSubTab]    = useState("daily");
  const [data,      setData]      = useState(null);
  const [loading,   setLoading]   = useState(false);
  const [error,     setError]     = useState(null);
  const [showRaw,   setShowRaw]   = useState(false);

  // ── Fetch ─────────────────────────────────────────────────────────────────
  const doFetch = useCallback(async (type) => {
    if (!deviceId) { setError("请输入设备 ID"); return; }
    setLoading(true); setError(null); setData(null);

    const params = new URLSearchParams({ deviceId });
    if (db) params.set("db", db);

    let path;
    if (type === "daily") {
      path = "/api/hecaray/dailyreport";
      params.set("date", date);
    } else if (type === "period") {
      path = "/api/hecaray/periodreport";
      params.set("startDate", startDate);
      params.set("endDate", endDate);
    } else if (type === "index") {
      path = "/api/hecaray/reportindex";
      params.set("startDate", startDate);
      params.set("endDate", endDate);
    } else if (type === "full") {
      path = "/api/hecaray/fullreport";
      params.set("date", date);
      params.set("target", target);
    } else if (type === "control") {
      path = "/api/hecaray/control";
      if (controlCmd) params.set("command", controlCmd);
    }

    try {
      let res;
      if (type === "control") {
        res = await fetch(path, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(Object.fromEntries(params)),
        });
      } else {
        res = await fetch(`${path}?${params}`);
      }
      const json = await res.json();
      if (json.code && json.code !== 200 && json.msg) {
        throw new Error(json.msg);
      }
      // Unwrap: server sends { code: 200, data: <payload> }
      let payload = json.data ?? json;
      // Extra safety: if Hecaray API double-wraps { data: { SleepData, ... } }
      if (payload?.data && payload.data.SleepData && !payload.SleepData) {
        payload = payload.data;
      }
      setData(payload);
    } catch (e) {
      setError(e.message || "请求失败");
    } finally {
      setLoading(false);
    }
  }, [deviceId, db, date, startDate, endDate, target, controlCmd]);

  // ── Derived: separate scalar metrics from nested data ─────────────────────
  const scalarData = data && typeof data === "object" && !Array.isArray(data)
    ? Object.fromEntries(Object.entries(data).filter(([, v]) =>
        typeof v === "string" || typeof v === "number" || typeof v === "boolean"
      ))
    : null;
  const nestedData = data && typeof data === "object" && !Array.isArray(data)
    ? Object.fromEntries(Object.entries(data).filter(([, v]) =>
        typeof v === "object" && v !== null
      ))
    : null;

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

      {/* ── Config panel ─────────────────────────────────────────────────── */}
      <div style={cardStyle}>
        <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 12, color: C.teal }}>
          Hecaray 设备配置
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 10, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 4 }}>设备 ID</div>
            <input type="text" value={deviceId} onChange={e => setDeviceId(e.target.value)}
              placeholder="输入设备ID" style={inputStyle} />
          </div>
          <div>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 4 }}>数据库 (db)</div>
            <input type="text" value={db} onChange={e => setDb(e.target.value)}
              placeholder="可选" style={inputStyle} />
          </div>
          <div>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 4 }}>查询日期</div>
            <input type="date" value={date} onChange={e => setDate(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 4 }}>Full Report Target</div>
            <input type="text" value={target} onChange={e => setTarget(e.target.value)}
              placeholder="strapdmo" style={inputStyle} />
          </div>
          <div>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 4 }}>Control 指令</div>
            <input type="text" value={controlCmd} onChange={e => setControlCmd(e.target.value)}
              placeholder="可选" style={inputStyle} />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10, alignItems: "flex-end" }}>
          <div>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 4 }}>周期开始日期</div>
            <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} style={inputStyle} />
          </div>
          <div>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 4 }}>周期结束日期</div>
            <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} style={inputStyle} />
          </div>
          <div style={{ gridColumn: "span 2", display: "flex", alignItems: "flex-end" }}>
            <button onClick={() => doFetch(subTab)} disabled={loading || !deviceId}
              style={{
                width: "100%", padding: "8px 0", borderRadius: 8, fontSize: 12, cursor: loading ? "not-allowed" : "pointer",
                background: C.tealF, border: `0.5px solid ${C.teal}`, color: C.teal,
                fontWeight: 600, opacity: loading ? .6 : 1,
              }}>
              {loading ? "加载中…" : `获取 ${SUB_TABS.find(t => t.k === subTab)?.l || "报告"}`}
            </button>
          </div>
        </div>
      </div>

      {/* ── Sub-tabs ─────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", gap: 6 }}>
        {SUB_TABS.map(({ k, l }) => (
          <button key={k} onClick={() => setSubTab(k)} style={btnBase(subTab === k, C.blue)}>
            {l}
          </button>
        ))}
      </div>

      {/* ── Status banners ───────────────────────────────────────────────── */}
      {loading && (
        <div style={{ ...cardStyle, background: C.tealF, border: `0.5px solid ${C.teal}44`, fontSize: 12, color: C.teal }}>
          ◎ 正在请求 Hecaray API…
        </div>
      )}
      {error && !loading && (
        <div style={{ ...cardStyle, background: C.redF, border: `0.5px solid ${C.red}44`, fontSize: 12, color: C.red }}>
          ✕ 请求失败: {error}
        </div>
      )}

      {/* ── Results ──────────────────────────────────────────────────────── */}
      {data && !loading && (() => {
        const hasSleepData = data.SleepData != null || data.sleep_score != null || data.bed_duration != null || data.stages != null;
        return (<>

          {/* Rich sleep report visualization when sleep data fields are detected */}
          {hasSleepData && (
            <HecaraySleepReport data={data} />
          )}

          {/* Fallback: generic display for non-structured responses */}
          {!hasSleepData && (
            <>
              {/* Scalar metrics */}
              {scalarData && Object.keys(scalarData).length > 0 && (
                <MetricsGrid data={scalarData} title="核心指标" />
              )}

              {/* Nested objects / arrays */}
              {nestedData && Object.keys(nestedData).length > 0 && (
                Object.entries(nestedData).map(([key, val]) => (
                  <div key={key} style={cardStyle}>
                    <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 10, color: C.blue }}>{key}</div>
                    <JsonValue value={val} />
                  </div>
                ))
              )}

              {/* Array response (e.g. periodreport returns array) */}
              {Array.isArray(data) && (
                <div style={cardStyle}>
                  <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 10, color: C.purple }}>
                    报告列表 ({data.length} 条)
                  </div>
                  <JsonValue value={data} />
                </div>
              )}
            </>
          )}

          {/* Raw JSON toggle */}
          <div style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: showRaw ? 10 : 0 }}>
              <div style={{ fontSize: 11, color: C.muted }}>原始 JSON 响应</div>
              <button onClick={() => setShowRaw(v => !v)} style={btnBase(showRaw, C.amber)}>
                {showRaw ? "隐藏" : "显示"}
              </button>
            </div>
            {showRaw && (
              <pre style={{
                background: C.surface, border: `0.5px solid ${C.border}`, borderRadius: 8,
                padding: 12, fontSize: 11, color: C.text, overflow: "auto",
                maxHeight: 400, fontFamily: "monospace", lineHeight: 1.5, margin: 0,
              }}>
                {JSON.stringify(data, null, 2)}
              </pre>
            )}
          </div>
        </>
        );
      })()}

      {/* ── Empty state ──────────────────────────────────────────────────── */}
      {!data && !loading && !error && (
        <div style={{
          ...cardStyle, textAlign: "center", padding: "40px 20px", color: C.muted,
        }}>
          <div style={{ fontSize: 28, marginBottom: 8 }}>⊙</div>
          <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 6 }}>Hecaray 健康报告</div>
          <div style={{ fontSize: 11, lineHeight: 1.8 }}>
            输入设备 ID 并选择报告类型，点击获取按钮查看数据。<br />
            支持日报、周期报告、报告索引、完整报告四种查询方式。
          </div>
        </div>
      )}
    </div>
  );
}
