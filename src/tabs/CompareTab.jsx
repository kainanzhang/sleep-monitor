import { useState, useCallback, useMemo } from "react";
import { C } from "../constants";
import { ahiSev, safeTime, downsample, addMins } from "../utils";
import { getSleepReport, getApiStatus } from "../qinglanApi";
import { normalizeReportData } from "../utils";
import { ScoreRing, DarkTip } from "../components/primitives";
import {
  BarChart, Bar, AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from "recharts";

// ─────────────────────────────────────────────────────────────────────────────
// CompareTab — side-by-side Qinglan vs Hecaray sleep report comparison
//
// Each source has independent device/date controls (different devices may
// record on different nights).
// ─────────────────────────────────────────────────────────────────────────────

const card = {
  background: C.card, border: `0.5px solid ${C.border}`,
  borderRadius: 14, padding: "16px 20px",
};

const inputStyle = {
  width: "100%", background: C.surface, border: `0.5px solid ${C.border}`,
  borderRadius: 7, padding: "7px 9px", fontSize: 12, color: C.text,
  outline: "none", boxSizing: "border-box",
};

const btnStyle = (active, color) => ({
  padding: "7px 14px", borderRadius: 8, cursor: "pointer", fontSize: 12,
  fontWeight: active ? 600 : 400,
  background: active ? color + "22" : "transparent",
  border: `0.5px solid ${active ? color : C.border}`,
  color: active ? color : C.muted,
  transition: "all .15s",
});

function fmtDur(mins) {
  if (mins == null || isNaN(mins) || +mins === 0) return "--";
  const h = Math.floor(+mins / 60), m = Math.round(+mins % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function fmtPct(part, total) {
  if (!total || +total === 0) return "--";
  return Math.round((+part / +total) * 100) + "%";
}

function scoreColor(s) {
  return s >= 80 ? C.green : s >= 65 ? C.teal : s >= 50 ? C.amber : C.red;
}

// ── Hecaray time parser ─────────────────────────────────────────────────────
function toTimeStr(val) {
  if (val == null) return "--:--";
  if (typeof val === "string") {
    const m = val.match(/(\d{2}):(\d{2})/);
    return m ? `${m[1]}:${m[2]}` : val.slice(0, 5);
  }
  if (typeof val === "number") {
    const ms = val > 1e12 ? val : val * 1000;
    const d = new Date(ms);
    if (isNaN(d.getTime())) return "--:--";
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  return "--:--";
}

function timeToMins(val) {
  if (val == null) return null;
  if (typeof val === "string") {
    const m = val.match(/(\d{2}):(\d{2})(?::(\d{2}))?/);
    if (m) return (+m[1]) * 60 + (+m[2]) + ((+m[3] || 0) / 60);
    return null;
  }
  if (typeof val === "number") {
    const ms = val > 1e12 ? val : val * 1000;
    const d = new Date(ms);
    if (isNaN(d.getTime())) return null;
    return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  }
  return null;
}

function minsBetween(a, b) {
  const ma = timeToMins(a), mb = timeToMins(b);
  if (ma == null || mb == null) return null;
  let diff = mb - ma;
  if (diff < 0) diff += 24 * 60;
  return Math.round(diff);
}

// ── Extract Hecaray metrics from API response ──────────────────────────────
function extractHecaray(raw) {
  if (!raw) return null;
  const sleep = raw.SleepData || raw;
  const timeData = raw.TimeData || null;
  const rateData = raw.RateData || null;
  const plusData = raw.PlusData || null;

  const gotobed   = sleep.gotobed_time ?? sleep.go_to_bed_time;
  const getoffbed = sleep.getoffbed_time ?? sleep.getup_time;
  const sleepTime = sleep.sleep_time;
  const wakeTime  = sleep.wake_time;

  const bedDur     = +(sleep.bed_duration ?? 0);
  const asleepDur  = +(sleep.asleep_duration ?? sleep.sleep_duration ?? 0);
  const deepDur    = +(sleep.deep_sleep_duration ?? sleep.deep_duration ?? 0);
  const lightDur   = +(sleep.light_sleep_duration ?? sleep.light_duration ?? 0);
  const awakeDur   = +(sleep.awake_duration ?? sleep.wake_duration ?? 0);
  const sleepScore = +(sleep.sleep_score ?? 0);
  const respScore  = +(sleep.respiration_score ?? 0);
  const apneaNum   = +(sleep.apnea_num ?? 0);
  const ambulNum   = +(sleep.ambulation_num ?? 0);
  const latency    = sleep.sleep_latency != null ? +sleep.sleep_latency : minsBetween(gotobed, sleepTime);
  const efficiency = sleep.sleep_efficiency != null ? +sleep.sleep_efficiency : (bedDur > 0 ? ((asleepDur / bedDur) * 100) : null);

  // AHI
  const ahi = sleep.AHI != null ? +sleep.AHI : (
    sleep.ahi != null ? +sleep.ahi : (
      asleepDur > 0 ? (apneaNum / (asleepDur / 60)) : 0
    )
  );

  // REM duration from stages or TimeData
  let remDur = 0;
  if (timeData?.types && timeData?.time_splits) {
    for (let i = 0; i < timeData.types.length && i < timeData.time_splits.length - 1; i++) {
      if (+timeData.types[i] === 2) {
        const d = minsBetween(timeData.time_splits[i], timeData.time_splits[i + 1]);
        if (d != null) remDur += d;
      }
    }
  } else if (Array.isArray(raw.stages) && raw.stages.length > 0) {
    for (const seg of raw.stages) {
      if (Array.isArray(seg) && seg.length >= 3 && +seg[2] === 2) {
        const d = minsBetween(seg[0], seg[1]);
        if (d != null) remDur += d;
      }
    }
  }
  if (remDur === 0) {
    const rem = asleepDur - deepDur - lightDur;
    remDur = rem > 0 ? rem : 0;
  }

  // HR / BR time-series arrays (for chart comparison)
  const hrsArr = rateData?.hrs ?? raw.hrs ?? [];
  const brsArr = rateData?.brs ?? raw.brs ?? [];
  const rateSplits = rateData?.time_splits ?? raw.hr_br_time_split_point ?? [];
  const hrStats = {
    min: +(plusData?.min_hr ?? sleep.min_hr ?? (hrsArr.length ? Math.min(...hrsArr) : 0)),
    avg: +(plusData?.ave_hr ?? sleep.ave_hr ?? (hrsArr.length ? Math.round(hrsArr.reduce((a, b) => a + b, 0) / hrsArr.length) : 0)),
    max: +(plusData?.max_hr ?? sleep.max_hr ?? (hrsArr.length ? Math.max(...hrsArr) : 0)),
  };
  const brStats = {
    min: +(sleep.min_br ?? (brsArr.length ? Math.min(...brsArr) : 0)),
    avg: +(plusData?.ave_br ?? sleep.ave_br ?? (brsArr.length ? Math.round(brsArr.reduce((a, b) => a + b, 0) / brsArr.length) : 0)),
    max: +(sleep.max_br ?? (brsArr.length ? Math.max(...brsArr) : 0)),
  };

  // Sleep stage segments for hypnogram
  const stageSegments = [];
  if (timeData?.types && timeData?.time_splits) {
    for (let i = 0; i < timeData.types.length && i < timeData.time_splits.length; i++) {
      stageSegments.push({
        type: +timeData.types[i],
        start: timeData.time_splits[i],
        end: timeData.time_splits[i + 1] || timeData.time_splits[i],
        startHH: toTimeStr(timeData.time_splits[i]),
        endHH: toTimeStr(timeData.time_splits[i + 1] || timeData.time_splits[i]),
      });
    }
  } else if (Array.isArray(raw.stages) && raw.stages.length > 0) {
    for (const seg of raw.stages) {
      if (Array.isArray(seg) && seg.length >= 3) {
        stageSegments.push({
          type: +seg[2], start: seg[0], end: seg[1],
          startHH: toTimeStr(seg[0]), endHH: toTimeStr(seg[1]),
        });
      }
    }
  }

  // HR/BR chart data
  const rateChartData = Array.isArray(hrsArr) && hrsArr.length > 0
    ? hrsArr.map((hr, i) => ({
        time: rateSplits?.[i] != null ? toTimeStr(rateSplits[i]) : `#${i + 1}`,
        hr: hr ?? null, br: brsArr?.[i] ?? null,
      }))
    : [];

  return {
    date: sleep.date || "--",
    device: sleep.device_name || sleep.device_id || "--",
    gotobed: toTimeStr(gotobed),
    getoffbed: toTimeStr(getoffbed),
    sleepTime: toTimeStr(sleepTime),
    wakeTime: toTimeStr(wakeTime),
    gotobedRaw: gotobed,
    getoffbedRaw: getoffbed,
    bedDur, asleepDur, deepDur, lightDur, remDur, awakeDur,
    sleepScore, respScore, ahi, apneaNum, ambulNum,
    latency, efficiency,
    hrStats, brStats,
    rateChartData, stageSegments,
  };
}

// ── Extract Qinglan metrics from today data ────────────────────────────────
function extractQinglan(today) {
  if (!today) return null;
  const sl = today.sleepIndexCommonList || [];
  const getMin = st => parseInt(sl.find(x => String(x.status) === st)?.value || "0");
  const remDur      = getMin("7") || today.eyeMovementVo?.totalDuration || 0;

  const sleepTotal = +today.sleepTotalTime || 0;
  const deepDur    = getMin("0");
  const lightDur   = getMin("1");
  const awakeDur   = getMin("2");
  const leaveBedDur = getMin("3");
  const latency    = getMin("5");

  // Time-series chart data
  const getBedIdx = safeTime(today.getBedIdx) || "22:00";
  const breathChartData = downsample(today.breathRateVo?.dataList || [], 130)
    .map(({ i, v }) => ({ t: addMins(getBedIdx, Math.round(i)), v }));
  const heartChartData = downsample(today.heartRateVo?.dataList || [], 130)
    .map(({ i, v }) => ({ t: addMins(getBedIdx, Math.round(i)), v }));

  // Sleep stage segments for hypnogram (Qinglan uses statisticalData[])
  const stageSegments = Array.isArray(today.statisticalData)
    ? today.statisticalData.map(seg => ({
        type: +seg.status,
        startHH: safeTime(seg.startTime) || "--:--",
        endHH: safeTime(seg.endTime) || "--:--",
      }))
    : [];

  return {
    date: today.date || "--",
    uid: today.uid || "--",
    version: today.version || "2.1",
    getBed: getBedIdx,
    leaveBed: safeTime(today.leaveBedIdx) || "--:--",
    sleepStart: safeTime(today.sleepStIdx) || "--:--",
    sleepEnd: safeTime(today.sleepEdIdx) || "--:--",
    sleepTotal,
    deepDur, lightDur, remDur, awakeDur, leaveBedDur,
    score: today.score || 0,
    scoreLabel: today.scoreLabel || "--",
    efficiency: today.sleepEfficiency || 0,
    ahi: parseFloat(today.ahi || "0"),
    leaveBedCount: today.leaveBedCount || 0,
    latency,
    hrStats: {
      min: today.heartRateVo?.min ?? 0,
      avg: today.heartRateVo?.avg ?? 0,
      max: today.heartRateVo?.max ?? 0,
    },
    brStats: {
      min: today.breathRateVo?.min ?? 0,
      avg: today.breathRateVo?.avg ?? 0,
      max: today.breathRateVo?.max ?? 0,
    },
    breathChartData, heartChartData, stageSegments,
  };
}

// ── Comparison row component ────────────────────────────────────────────────
function CompareRow({ label, qVal, hVal, unit = "", colorFn }) {
  const qc = colorFn ? colorFn(qVal) : C.text;
  const hc = colorFn ? colorFn(hVal) : C.text;
  return (
    <div style={{
      display: "grid", gridTemplateColumns: "140px 1fr 1fr", gap: 0,
      borderBottom: `0.5px solid ${C.hint}`, padding: "9px 0",
    }}>
      <div style={{ fontSize: 12, color: C.muted, padding: "4px 8px 4px 0" }}>{label}</div>
      <div style={{ fontSize: 14, fontWeight: 700, color: qc, fontFamily: "monospace", textAlign: "center" }}>
        {qVal ?? "--"}<span style={{ fontSize: 10, fontWeight: 400, color: C.muted, marginLeft: 3 }}>{unit}</span>
      </div>
      <div style={{ fontSize: 14, fontWeight: 700, color: hc, fontFamily: "monospace", textAlign: "center" }}>
        {hVal ?? "--"}<span style={{ fontSize: 10, fontWeight: 400, color: C.muted, marginLeft: 3 }}>{unit}</span>
      </div>
    </div>
  );
}

// ── Diff bar (visual comparison) ────────────────────────────────────────────
function DiffBar({ label, qVal, hVal, unit = "", maxVal, qColor, hColor }) {
  const max = maxVal || Math.max(+qVal || 0, +hVal || 0, 1);
  const qPct = ((+qVal || 0) / max) * 100;
  const hPct = ((+hVal || 0) / max) * 100;
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 11, color: C.muted, marginBottom: 4 }}>{label}</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, marginBottom: 2 }}>
            <span style={{ color: C.teal }}>清澜</span>
            <span style={{ color: C.teal, fontFamily: "monospace", fontWeight: 600 }}>{qVal ?? "--"}{unit}</span>
          </div>
          <div style={{ height: 6, borderRadius: 3, background: C.hint, overflow: "hidden" }}>
            <div style={{ width: qPct + "%", height: "100%", background: qColor || C.teal, borderRadius: 3, transition: "width .5s" }} />
          </div>
        </div>
        <div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, marginBottom: 2 }}>
            <span style={{ color: C.blue }}>Hecaray</span>
            <span style={{ color: C.blue, fontFamily: "monospace", fontWeight: 600 }}>{hVal ?? "--"}{unit}</span>
          </div>
          <div style={{ height: 6, borderRadius: 3, background: C.hint, overflow: "hidden" }}>
            <div style={{ width: hPct + "%", height: "100%", background: hColor || C.blue, borderRadius: 3, transition: "width .5s" }} />
          </div>
        </div>
      </div>
    </div>
  );
}


// ── Stage color/label maps for comparison hypnogram ─────────────────────────
// Qinglan: 0=深睡 1=浅睡 2=清醒 3=离床 7=REM
// Hecaray: 1=清醒 2=REM 3=浅睡 4=深睡
const Q_STAGE_COLOR = { 0: C.purple, 1: "rgba(0,223,200,.55)", 2: C.amber, 3: C.red, 7: C.blue };
const H_STAGE_COLOR = { 4: C.purple, 3: "rgba(0,223,200,.55)", 1: C.amber, 2: C.blue };
const Q_STAGE_LABEL = { 0: "深睡", 1: "浅睡", 2: "清醒", 3: "离床", 7: "REM" };
const H_STAGE_LABEL = { 4: "深睡", 3: "浅睡", 1: "清醒", 2: "REM" };

function CompareHypnogram({ segments, source }) {
  const colorMap = source === "hecaray" ? H_STAGE_COLOR : Q_STAGE_COLOR;
  const labelMap = source === "hecaray" ? H_STAGE_LABEL : Q_STAGE_LABEL;
  if (!segments || segments.length === 0) return null;

  // Calculate total timeline in minutes for proportional bar widths
  const firstStart = timeToMins(segments[0].startHH);
  const lastEnd = timeToMins(segments[segments.length - 1].endHH);
  let totalMins = lastEnd != null && firstStart != null ? lastEnd - firstStart : null;
  if (totalMins == null || totalMins <= 0) totalMins = 480; // fallback 8h

  // Build time axis ticks
  const tickCount = Math.min(Math.ceil(totalMins / 60) + 1, 12);
  const ticks = [];
  for (let i = 0; i < tickCount; i++) {
    const m = firstStart != null ? firstStart + i * 60 : i * 60;
    const h = Math.floor(m / 60) % 24, mi = Math.round(m % 60);
    const pct = (i * 60 / totalMins) * 100;
    if (pct > 100) break;
    ticks.push({ pct, label: `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}` });
  }

  return (
    <div style={{ overflowX: "auto" }}>
      <div style={{ position: "relative", height: 36, minWidth: 400 }}>
        {segments.map((seg, i) => {
          const startM = timeToMins(seg.startHH);
          const endM = timeToMins(seg.endHH);
          if (startM == null || endM == null) return null;
          let segDur = endM - startM;
          if (segDur < 0) segDur += 24 * 60;
          let segStart = startM - (firstStart ?? 0);
          if (segStart < 0) segStart += 24 * 60;
          const left = Math.max(0, (segStart / totalMins) * 100);
          const width = Math.max(0.5, (segDur / totalMins) * 100);
          const col = colorMap[seg.type] || C.muted;
          const lbl = labelMap[seg.type] || `type=${seg.type}`;
          return (
            <div key={i}
              title={`${lbl} ${seg.startHH}–${seg.endHH}`}
              style={{
                position: "absolute", top: 0, height: 36,
                left: `${left}%`, width: `${width}%`,
                background: col, opacity: 0.85, borderRadius: 3,
                cursor: "default", transition: "opacity .2s",
              }}
              onMouseEnter={e => e.currentTarget.style.opacity = "1"}
              onMouseLeave={e => e.currentTarget.style.opacity = ".85"}
            />
          );
        })}
      </div>
      {/* Time axis */}
      <div style={{ position: "relative", height: 16, minWidth: 400 }}>
        {ticks.map((tk, i) => (
          <span key={i} style={{
            position: "absolute", left: `${tk.pct}%`, fontSize: 9, color: C.muted,
            transform: tk.pct <= 1 ? "translateX(0)" : tk.pct >= 99 ? "translateX(-100%)" : "translateX(-50%)",
            whiteSpace: "nowrap",
          }}>{tk.label}</span>
        ))}
      </div>
    </div>
  );
}

// ═════════════════════════════════════════════════════════════════════════════
export default function CompareTab({ today: propToday, version }) {
  const apiConfigured = useMemo(() => getApiStatus().configured, []);

  // ── Qinglan config (independent from main app) ────────────────────────────
  const [qUid, setQUid] = useState("FDFC9B1C9583");
  const [qDate, setQDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [qVersion, setQVersion] = useState(version || "2.1");

  // ── Hecaray config (independent) ──────────────────────────────────────────
  const [hDeviceId, setHDeviceId] = useState("41982104");
  const [hDb, setHDb] = useState("x2_prod");
  const [hTarget, setHTarget] = useState("strapdmo");
  const [hDate, setHDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });

  // ── Data state ────────────────────────────────────────────────────────────
  const [qData, setQData] = useState(null);
  const [hData, setHData] = useState(null);
  const [qLoading, setQLoading] = useState(false);
  const [hLoading, setHLoading] = useState(false);
  const [qError, setQError] = useState(null);
  const [hError, setHError] = useState(null);

  // Use prop today as initial Qinglan data
  const [usePropToday, setUsePropToday] = useState(true);

  // ── Fetch Qinglan ─────────────────────────────────────────────────────────
  const fetchQinglan = useCallback(async () => {
    if (!apiConfigured) { setQError("API not configured"); return; }
    if (!qDate || !/^\d{4}-\d{2}-\d{2}$/.test(qDate)) { setQError("Invalid date"); return; }
    setQLoading(true); setQError(null); setUsePropToday(false);
    try {
      const data = await getSleepReport(qUid, qDate, qVersion);
      if (data) setQData({ ...normalizeReportData(data), version: qVersion });
      else setQError("No data returned");
    } catch (e) {
      setQError(e.message || "Fetch failed");
    } finally {
      setQLoading(false);
    }
  }, [qUid, qDate, qVersion, apiConfigured]);

  // ── Fetch Hecaray ─────────────────────────────────────────────────────────
  const fetchHecaray = useCallback(async () => {
    if (!hDeviceId || !hDate) { setHError("Device ID and date required"); return; }
    setHLoading(true); setHError(null);
    const params = new URLSearchParams({ deviceId: hDeviceId, date: hDate });
    if (hDb) params.set("db", hDb);
    if (hTarget) params.set("target", hTarget);
    try {
      const res = await fetch(`/api/hecaray/fullreport?${params}`);
      const json = await res.json();
      if (json.code && json.code !== 200 && json.msg) throw new Error(json.msg);
      let payload = json.data ?? json;
      if (payload?.data && payload.data.SleepData && !payload.SleepData) payload = payload.data;
      setHData(payload);
    } catch (e) {
      setHError(e.message || "Fetch failed");
    } finally {
      setHLoading(false);
    }
  }, [hDeviceId, hDb, hDate, hTarget]);

  // ── Fetch both ────────────────────────────────────────────────────────────
  const fetchBoth = useCallback(() => { fetchQinglan(); fetchHecaray(); }, [fetchQinglan, fetchHecaray]);

  // ── Extract metrics ───────────────────────────────────────────────────────
  const qMetrics = useMemo(() => {
    if (usePropToday && propToday) return extractQinglan(propToday);
    if (qData) return extractQinglan(qData);
    return null;
  }, [usePropToday, propToday, qData]);

  const hMetrics = useMemo(() => extractHecaray(hData), [hData]);

  // ── Chart data for bar comparison ─────────────────────────────────────────
  const barData = useMemo(() => {
    if (!qMetrics && !hMetrics) return [];
    const q = qMetrics || {};
    const h = hMetrics || {};
    return [
      { name: "深睡",     qinglan: q.deepDur || 0,    hecaray: h.deepDur || 0 },
      { name: "浅睡",     qinglan: q.lightDur || 0,   hecaray: h.lightDur || 0 },
      { name: "REM",      qinglan: q.remDur || 0,     hecaray: h.remDur || 0 },
      { name: "清醒",     qinglan: q.awakeDur || 0,   hecaray: h.awakeDur || 0 },
    ];
  }, [qMetrics, hMetrics]);

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

      {/* ── Config panels ──────────────────────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        {/* Qinglan config */}
        <div style={card}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 10, color: C.teal }}>
            清澜 (Qinglan) 配置
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
            <div>
              <div style={{ fontSize: 10, color: C.muted, marginBottom: 3 }}>设备 UID</div>
              <input type="text" value={qUid} onChange={e => setQUid(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <div style={{ fontSize: 10, color: C.muted, marginBottom: 3 }}>查询日期</div>
              <input type="date" value={qDate} onChange={e => setQDate(e.target.value)} style={inputStyle} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <div style={{ display: "flex", gap: 4 }}>
              {["2.0", "2.1"].map(v => (
                <button key={v} onClick={() => setQVersion(v)} style={btnStyle(qVersion === v, C.teal)}>
                  v{v}
                </button>
              ))}
            </div>
            <div style={{ flex: 1 }} />
            <button onClick={fetchQinglan} disabled={qLoading || !apiConfigured} style={{
              ...btnStyle(true, C.teal), opacity: (qLoading || !apiConfigured) ? 0.5 : 1,
              cursor: (qLoading || !apiConfigured) ? "not-allowed" : "pointer",
            }}>
              {qLoading ? "加载中…" : "获取清澜"}
            </button>
          </div>
          {usePropToday && propToday && (
            <div style={{ fontSize: 10, color: C.teal, marginTop: 6 }}>
              正在使用当前已加载的清澜数据 ({propToday.date})
            </div>
          )}
        </div>

        {/* Hecaray config */}
        <div style={card}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 10, color: C.blue }}>
            Hecaray 配置
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
            <div>
              <div style={{ fontSize: 10, color: C.muted, marginBottom: 3 }}>设备 ID</div>
              <input type="text" value={hDeviceId} onChange={e => setHDeviceId(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <div style={{ fontSize: 10, color: C.muted, marginBottom: 3 }}>数据库</div>
              <input type="text" value={hDb} onChange={e => setHDb(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <div style={{ fontSize: 10, color: C.muted, marginBottom: 3 }}>Target</div>
              <input type="text" value={hTarget} onChange={e => setHTarget(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <div style={{ fontSize: 10, color: C.muted, marginBottom: 3 }}>查询日期</div>
              <input type="date" value={hDate} onChange={e => setHDate(e.target.value)} style={inputStyle} />
            </div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button onClick={fetchHecaray} disabled={hLoading} style={{
              ...btnStyle(true, C.blue), opacity: hLoading ? 0.5 : 1,
              cursor: hLoading ? "not-allowed" : "pointer",
            }}>
              {hLoading ? "加载中…" : "获取 Hecaray"}
            </button>
          </div>
        </div>
      </div>

      {/* ── Fetch both button ──────────────────────────────────────────────── */}
      <div style={{ display: "flex", justifyContent: "center" }}>
        <button onClick={fetchBoth} disabled={qLoading || hLoading} style={{
          padding: "10px 32px", borderRadius: 10, fontSize: 13, fontWeight: 700,
          cursor: (qLoading || hLoading) ? "not-allowed" : "pointer",
          background: `linear-gradient(90deg, ${C.teal}22, ${C.blue}22)`,
          border: `1px solid ${C.teal}44`,
          color: C.text,
          opacity: (qLoading || hLoading) ? 0.5 : 1,
        }}>
          {(qLoading || hLoading) ? "获取中…" : "同时获取两份报告"}
        </button>
      </div>

      {/* ── Status banners ─────────────────────────────────────────────────── */}
      {(qError || hError) && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {qError && (
            <div style={{ ...card, background: C.redF, border: `0.5px solid ${C.red}44`, fontSize: 12, color: C.red }}>
              清澜: {qError}
            </div>
          )}
          {hError && (
            <div style={{ ...card, background: C.redF, border: `0.5px solid ${C.red}44`, fontSize: 12, color: C.red }}>
              Hecaray: {hError}
            </div>
          )}
        </div>
      )}

      {/* ── Comparison content ─────────────────────────────────────────────── */}
      {(qMetrics || hMetrics) && (<>

        {/* Score comparison */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div style={{ ...card, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <div style={{ fontSize: 11, color: C.teal, fontWeight: 600, marginBottom: 4 }}>清澜 · {qMetrics?.date || "--"}</div>
            {qMetrics ? <ScoreRing score={qMetrics.score} size={120} /> : (
              <div style={{ color: C.muted, fontSize: 12, padding: 30 }}>无数据</div>
            )}
            {qMetrics && (
              <div style={{ fontSize: 11, color: scoreColor(qMetrics.score), fontWeight: 600 }}>
                {qMetrics.scoreLabel}
              </div>
            )}
          </div>
          <div style={{ ...card, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <div style={{ fontSize: 11, color: C.blue, fontWeight: 600, marginBottom: 4 }}>Hecaray · {hMetrics?.date || "--"}</div>
            {hMetrics ? <ScoreRing score={hMetrics.sleepScore} size={120} /> : (
              <div style={{ color: C.muted, fontSize: 12, padding: 30 }}>无数据</div>
            )}
            {hMetrics && (
              <div style={{ fontSize: 11, color: scoreColor(hMetrics.sleepScore), fontWeight: 600 }}>
                睡眠总评分
              </div>
            )}
          </div>
        </div>

        {/* ── Side-by-side metric table ───────────────────────────────────── */}
        <div style={card}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>核心指标对比</div>
          {/* Header */}
          <div style={{
            display: "grid", gridTemplateColumns: "140px 1fr 1fr", gap: 0,
            borderBottom: `1px solid ${C.border}`, paddingBottom: 8, marginBottom: 4,
          }}>
            <div style={{ fontSize: 11, color: C.muted }}>指标</div>
            <div style={{ fontSize: 11, color: C.teal, textAlign: "center", fontWeight: 600 }}>清澜 (Qinglan)</div>
            <div style={{ fontSize: 11, color: C.blue, textAlign: "center", fontWeight: 600 }}>Hecaray</div>
          </div>

          <CompareRow label="综合评分" qVal={qMetrics?.score} hVal={hMetrics?.sleepScore} colorFn={scoreColor} />
          <CompareRow label="睡眠总时长" qVal={qMetrics ? fmtDur(qMetrics.sleepTotal) : "--"} hVal={hMetrics ? fmtDur(hMetrics.asleepDur) : "--"} />
          <CompareRow label="卧床时长" qVal={qMetrics ? fmtDur(qMetrics.sleepTotal) : "--"} hVal={hMetrics ? fmtDur(hMetrics.bedDur) : "--"} />
          <CompareRow label="深度睡眠" qVal={qMetrics ? fmtDur(qMetrics.deepDur) : "--"} hVal={hMetrics ? fmtDur(hMetrics.deepDur) : "--"} />
          <CompareRow label="浅度睡眠" qVal={qMetrics ? fmtDur(qMetrics.lightDur) : "--"} hVal={hMetrics ? fmtDur(hMetrics.lightDur) : "--"} />
          <CompareRow label="REM 眼动" qVal={qMetrics ? fmtDur(qMetrics.remDur) : "--"} hVal={hMetrics ? fmtDur(hMetrics.remDur) : "--"} />
          <CompareRow label="清醒时长" qVal={qMetrics ? fmtDur(qMetrics.awakeDur) : "--"} hVal={hMetrics ? fmtDur(hMetrics.awakeDur) : "--"} />
          <CompareRow label="睡眠效率" qVal={qMetrics ? qMetrics.efficiency + "%" : "--"} hVal={hMetrics?.efficiency != null ? hMetrics.efficiency.toFixed(1) + "%" : "--"} colorFn={v => { const n = parseFloat(v); return isNaN(n) ? C.muted : n >= 85 ? C.green : C.amber; }} />
          <CompareRow label="入睡潜伏" qVal={qMetrics ? qMetrics.latency + "min" : "--"} hVal={hMetrics?.latency != null ? hMetrics.latency + "min" : "--"} colorFn={v => { const n = parseInt(v); return isNaN(n) ? C.muted : n > 30 ? C.amber : C.green; }} />
          <CompareRow label="AHI 指数" qVal={qMetrics?.ahi} hVal={hMetrics ? hMetrics.ahi.toFixed(1) : "--"} colorFn={v => ahiSev(parseFloat(v || "0")).color} />
          <CompareRow label="呼吸暂停次数" qVal={qMetrics?.leaveBedCount ?? "--"} hVal={hMetrics?.apneaNum ?? "--"} />
          <CompareRow label="离床次数" qVal={qMetrics?.leaveBedCount ?? "--"} hVal={hMetrics?.ambulNum ?? "--"} />
        </div>

        {/* ── Time points comparison ──────────────────────────────────────── */}
        <div style={card}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>关键时间点对比</div>
          <div style={{
            display: "grid", gridTemplateColumns: "140px 1fr 1fr", gap: 0,
            borderBottom: `1px solid ${C.border}`, paddingBottom: 8, marginBottom: 4,
          }}>
            <div style={{ fontSize: 11, color: C.muted }}>时间点</div>
            <div style={{ fontSize: 11, color: C.teal, textAlign: "center", fontWeight: 600 }}>清澜</div>
            <div style={{ fontSize: 11, color: C.blue, textAlign: "center", fontWeight: 600 }}>Hecaray</div>
          </div>
          <CompareRow label="上床时间" qVal={qMetrics?.getBed} hVal={hMetrics?.gotobed} />
          <CompareRow label="入睡时间" qVal={qMetrics?.sleepStart} hVal={hMetrics?.sleepTime} />
          <CompareRow label="醒来时间" qVal={qMetrics?.sleepEnd} hVal={hMetrics?.wakeTime} />
          <CompareRow label="离床时间" qVal={qMetrics?.leaveBed} hVal={hMetrics?.getoffbed} />
        </div>

        {/* ── Heart / Breath rate comparison ──────────────────────────────── */}
        <div style={card}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>心率 / 呼吸率对比</div>
          <div style={{
            display: "grid", gridTemplateColumns: "140px 1fr 1fr", gap: 0,
            borderBottom: `1px solid ${C.border}`, paddingBottom: 8, marginBottom: 4,
          }}>
            <div style={{ fontSize: 11, color: C.muted }}>指标</div>
            <div style={{ fontSize: 11, color: C.teal, textAlign: "center", fontWeight: 600 }}>清澜</div>
            <div style={{ fontSize: 11, color: C.blue, textAlign: "center", fontWeight: 600 }}>Hecaray</div>
          </div>
          <CompareRow label="心率 最低" qVal={qMetrics?.hrStats?.min} hVal={hMetrics?.hrStats?.min} unit="bpm" />
          <CompareRow label="心率 平均" qVal={qMetrics?.hrStats?.avg} hVal={hMetrics?.hrStats?.avg} unit="bpm" />
          <CompareRow label="心率 最高" qVal={qMetrics?.hrStats?.max} hVal={hMetrics?.hrStats?.max} unit="bpm" />
          <CompareRow label="呼吸 最低" qVal={qMetrics?.brStats?.min} hVal={hMetrics?.brStats?.min} unit="次/分" />
          <CompareRow label="呼吸 平均" qVal={qMetrics?.brStats?.avg} hVal={hMetrics?.brStats?.avg} unit="次/分" />
          <CompareRow label="呼吸 最高" qVal={qMetrics?.brStats?.max} hVal={hMetrics?.brStats?.max} unit="次/分" />
        </div>

        {/* ── Visual bar comparison ───────────────────────────────────────── */}
        {barData.length > 0 && (
          <div style={card}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>睡眠结构对比 (分钟)</div>

            {/* Diff bars */}
            {qMetrics && hMetrics && (<>
              <DiffBar label="睡眠总时长 (min)" qVal={qMetrics.sleepTotal} hVal={hMetrics.asleepDur} qColor={C.teal} hColor={C.blue} maxVal={Math.max(qMetrics.sleepTotal, hMetrics.asleepDur, 1)} />
              <DiffBar label="深度睡眠 (min)" qVal={qMetrics.deepDur} hVal={hMetrics.deepDur} qColor={C.purple} hColor={C.purple + "aa"} maxVal={Math.max(qMetrics.deepDur, hMetrics.deepDur, 1)} />
              <DiffBar label="浅度睡眠 (min)" qVal={qMetrics.lightDur} hVal={hMetrics.lightDur} qColor="rgba(0,223,200,.6)" hColor="rgba(96,165,250,.6)" maxVal={Math.max(qMetrics.lightDur, hMetrics.lightDur, 1)} />
              <DiffBar label="REM 眼动 (min)" qVal={qMetrics.remDur} hVal={hMetrics.remDur} qColor={C.blue} hColor={C.blue + "aa"} maxVal={Math.max(qMetrics.remDur, hMetrics.remDur, 1)} />
              <DiffBar label="AHI 指数" qVal={qMetrics.ahi} hVal={hMetrics.ahi.toFixed(1)} qColor={ahiSev(qMetrics.ahi).color} hColor={ahiSev(hMetrics.ahi).color} maxVal={Math.max(qMetrics.ahi, hMetrics.ahi, 30)} />
            </>)}

            {/* Grouped bar chart */}
            <div style={{ marginTop: 16 }}>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={barData} margin={{ top: 4, right: 8, left: -10, bottom: 0 }} barSize={20} barGap={4}>
                  <CartesianGrid stroke={C.hint} strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: C.muted, fontSize: 11 }} tickLine={false} />
                  <YAxis tick={{ fill: C.muted, fontSize: 10 }} tickLine={false} />
                  <Tooltip content={<DarkTip />} />
                  <Legend wrapperStyle={{ fontSize: 11, color: C.muted }} />
                  <Bar dataKey="qinglan" name="清澜" fill={C.teal} radius={[3, 3, 0, 0]} />
                  <Bar dataKey="hecaray" name="Hecaray" fill={C.blue} radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* ── Heart rate time-series comparison ──────────────────────────── */}
        {(qMetrics?.heartChartData?.length > 0 || hMetrics?.rateChartData?.length > 0) && (
          <div style={card}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>心率时间轴对比</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div>
                <div style={{ fontSize: 11, color: C.teal, fontWeight: 600, marginBottom: 6 }}>清澜 · 心率</div>
                {qMetrics?.heartChartData?.length > 0 ? (
                  <ResponsiveContainer width="100%" height={160}>
                    <AreaChart data={qMetrics.heartChartData} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
                      <CartesianGrid stroke={C.hint} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="t" tick={{ fill: C.muted, fontSize: 9 }} tickLine={false} interval="preserveStartEnd" minTickGap={40} />
                      <YAxis tick={{ fill: C.muted, fontSize: 10 }} tickLine={false} domain={["auto", "auto"]} />
                      <Tooltip content={<DarkTip />} />
                      <Area type="monotone" dataKey="v" name="心率" stroke={C.teal} fill={C.teal + "22"} strokeWidth={1.5} dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : <div style={{ color: C.muted, fontSize: 11, padding: "40px 0", textAlign: "center" }}>无数据</div>}
              </div>
              <div>
                <div style={{ fontSize: 11, color: C.blue, fontWeight: 600, marginBottom: 6 }}>Hecaray · 心率</div>
                {hMetrics?.rateChartData?.length > 0 ? (
                  <ResponsiveContainer width="100%" height={160}>
                    <AreaChart data={hMetrics.rateChartData} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
                      <CartesianGrid stroke={C.hint} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="time" tick={{ fill: C.muted, fontSize: 9 }} tickLine={false} interval="preserveStartEnd" minTickGap={40} />
                      <YAxis tick={{ fill: C.muted, fontSize: 10 }} tickLine={false} domain={["auto", "auto"]} />
                      <Tooltip content={<DarkTip />} />
                      <Area type="monotone" dataKey="hr" name="心率" stroke={C.blue} fill={C.blue + "22"} strokeWidth={1.5} dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : <div style={{ color: C.muted, fontSize: 11, padding: "40px 0", textAlign: "center" }}>无数据</div>}
              </div>
            </div>
          </div>
        )}

        {/* ── Breath rate time-series comparison ─────────────────────────── */}
        {(qMetrics?.breathChartData?.length > 0 || hMetrics?.rateChartData?.length > 0) && (
          <div style={card}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>呼吸率时间轴对比</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div>
                <div style={{ fontSize: 11, color: C.teal, fontWeight: 600, marginBottom: 6 }}>清澜 · 呼吸率</div>
                {qMetrics?.breathChartData?.length > 0 ? (
                  <ResponsiveContainer width="100%" height={160}>
                    <AreaChart data={qMetrics.breathChartData} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
                      <CartesianGrid stroke={C.hint} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="t" tick={{ fill: C.muted, fontSize: 9 }} tickLine={false} interval="preserveStartEnd" minTickGap={40} />
                      <YAxis tick={{ fill: C.muted, fontSize: 10 }} tickLine={false} domain={["auto", "auto"]} />
                      <Tooltip content={<DarkTip />} />
                      <Area type="monotone" dataKey="v" name="呼吸率" stroke={C.teal} fill={C.teal + "22"} strokeWidth={1.5} dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : <div style={{ color: C.muted, fontSize: 11, padding: "40px 0", textAlign: "center" }}>无数据</div>}
              </div>
              <div>
                <div style={{ fontSize: 11, color: C.blue, fontWeight: 600, marginBottom: 6 }}>Hecaray · 呼吸率</div>
                {hMetrics?.rateChartData?.length > 0 ? (
                  <ResponsiveContainer width="100%" height={160}>
                    <AreaChart data={hMetrics.rateChartData} margin={{ top: 4, right: 8, left: -10, bottom: 0 }}>
                      <CartesianGrid stroke={C.hint} strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="time" tick={{ fill: C.muted, fontSize: 9 }} tickLine={false} interval="preserveStartEnd" minTickGap={40} />
                      <YAxis tick={{ fill: C.muted, fontSize: 10 }} tickLine={false} domain={["auto", "auto"]} />
                      <Tooltip content={<DarkTip />} />
                      <Area type="monotone" dataKey="br" name="呼吸率" stroke={C.blue} fill={C.blue + "22"} strokeWidth={1.5} dot={false} />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : <div style={{ color: C.muted, fontSize: 11, padding: "40px 0", textAlign: "center" }}>无数据</div>}
              </div>
            </div>
          </div>
        )}

        {/* ── Sleep staging hypnogram comparison ─────────────────────────── */}
        {(qMetrics?.stageSegments?.length > 0 || hMetrics?.stageSegments?.length > 0) && (
          <div style={card}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>睡眠分期时间轴对比</div>
            {/* Qinglan hypnogram */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 11, color: C.teal, fontWeight: 600, marginBottom: 6 }}>清澜 · 睡眠分期</div>
              {qMetrics?.stageSegments?.length > 0 ? (
                <CompareHypnogram segments={qMetrics.stageSegments} source="qinglan" />
              ) : <div style={{ color: C.muted, fontSize: 11, padding: "20px 0", textAlign: "center" }}>无数据</div>}
            </div>
            {/* Hecaray hypnogram */}
            <div>
              <div style={{ fontSize: 11, color: C.blue, fontWeight: 600, marginBottom: 6 }}>Hecaray · 睡眠分期</div>
              {hMetrics?.stageSegments?.length > 0 ? (
                <CompareHypnogram segments={hMetrics.stageSegments} source="hecaray" />
              ) : <div style={{ color: C.muted, fontSize: 11, padding: "20px 0", textAlign: "center" }}>无数据</div>}
            </div>
            {/* Legend */}
            <div style={{ display: "flex", gap: 14, marginTop: 12, flexWrap: "wrap" }}>
              {[
                { l: "深睡", c: C.purple },
                { l: "浅睡", c: "rgba(0,223,200,.55)" },
                { l: "REM", c: C.blue },
                { l: "清醒", c: C.amber },
              ].map(({ l, c }) => (
                <div key={l} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: c, display: "inline-block" }} />
                  <span style={{ fontSize: 10, color: C.muted }}>{l}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Stage percentage comparison ─────────────────────────────────── */}
        {qMetrics && hMetrics && (
          <div style={card}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>睡眠占比对比</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              {/* Qinglan pie bar */}
              <div>
                <div style={{ fontSize: 11, color: C.teal, fontWeight: 600, marginBottom: 6 }}>清澜</div>
                <div style={{ display: "flex", height: 10, borderRadius: 5, overflow: "hidden" }}>
                  <div style={{ width: fmtPct(qMetrics.deepDur, qMetrics.sleepTotal), background: C.purple, transition: "width .5s" }} />
                  <div style={{ width: fmtPct(qMetrics.lightDur, qMetrics.sleepTotal), background: "rgba(0,223,200,.55)", transition: "width .5s" }} />
                  <div style={{ width: fmtPct(qMetrics.remDur, qMetrics.sleepTotal), background: C.blue, transition: "width .5s" }} />
                  <div style={{ width: fmtPct(qMetrics.awakeDur, qMetrics.sleepTotal), background: C.amber, transition: "width .5s" }} />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, marginTop: 6 }}>
                  {[
                    { l: "深睡", v: fmtPct(qMetrics.deepDur, qMetrics.sleepTotal), c: C.purple },
                    { l: "浅睡", v: fmtPct(qMetrics.lightDur, qMetrics.sleepTotal), c: "rgba(0,223,200,.55)" },
                    { l: "REM", v: fmtPct(qMetrics.remDur, qMetrics.sleepTotal), c: C.blue },
                    { l: "清醒", v: fmtPct(qMetrics.awakeDur, qMetrics.sleepTotal), c: C.amber },
                  ].map(({ l, v, c }) => (
                    <div key={l} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: c, display: "inline-block" }} />
                      <span style={{ fontSize: 10, color: C.muted }}>{l}</span>
                      <span style={{ fontSize: 10, color: C.text, fontFamily: "monospace", fontWeight: 600 }}>{v}</span>
                    </div>
                  ))}
                </div>
              </div>
              {/* Hecaray pie bar */}
              <div>
                <div style={{ fontSize: 11, color: C.blue, fontWeight: 600, marginBottom: 6 }}>Hecaray</div>
                <div style={{ display: "flex", height: 10, borderRadius: 5, overflow: "hidden" }}>
                  <div style={{ width: fmtPct(hMetrics.deepDur, hMetrics.asleepDur), background: C.purple, transition: "width .5s" }} />
                  <div style={{ width: fmtPct(hMetrics.lightDur, hMetrics.asleepDur), background: "rgba(0,223,200,.55)", transition: "width .5s" }} />
                  <div style={{ width: fmtPct(hMetrics.remDur, hMetrics.asleepDur), background: C.blue, transition: "width .5s" }} />
                  <div style={{ width: fmtPct(hMetrics.awakeDur, hMetrics.asleepDur + hMetrics.awakeDur), background: C.amber, transition: "width .5s" }} />
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, marginTop: 6 }}>
                  {[
                    { l: "深睡", v: fmtPct(hMetrics.deepDur, hMetrics.asleepDur), c: C.purple },
                    { l: "浅睡", v: fmtPct(hMetrics.lightDur, hMetrics.asleepDur), c: "rgba(0,223,200,.55)" },
                    { l: "REM", v: fmtPct(hMetrics.remDur, hMetrics.asleepDur), c: C.blue },
                    { l: "清醒", v: fmtPct(hMetrics.awakeDur, hMetrics.asleepDur + hMetrics.awakeDur), c: C.amber },
                  ].map(({ l, v, c }) => (
                    <div key={l} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: c, display: "inline-block" }} />
                      <span style={{ fontSize: 10, color: C.muted }}>{l}</span>
                      <span style={{ fontSize: 10, color: C.text, fontFamily: "monospace", fontWeight: 600 }}>{v}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

      </>)}

      {/* ── Empty state ────────────────────────────────────────────────────── */}
      {!qMetrics && !hMetrics && !qLoading && !hLoading && (
        <div style={{
          ...card, textAlign: "center", padding: "50px 20px", color: C.muted,
        }}>
          <div style={{ fontSize: 28, marginBottom: 10 }}>◎</div>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 8, color: C.text }}>
            清澜 vs Hecaray 睡眠报告对比
          </div>
          <div style={{ fontSize: 12, lineHeight: 1.8, maxWidth: 420, margin: "0 auto" }}>
            分别配置清澜和 Hecaray 的设备 ID 与查询日期（可以是不同日期），<br/>
            点击"同时获取两份报告"即可查看并排对比分析。
          </div>
        </div>
      )}
    </div>
  );
}
