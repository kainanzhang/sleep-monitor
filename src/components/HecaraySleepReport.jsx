import { useState, useMemo } from "react";
import { C } from "../constants";
import { ScoreRing, Pill, DarkTip } from "./primitives";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

// ─────────────────────────────────────────────────────────────────────────────
// HecaraySleepReport — visualization for flat Hecaray API sleep report
//
// The API returns all fields at the TOP LEVEL (flat object):
//   sleep_score, bed_duration, asleep_duration, deep_sleep_duration,
//   stages: [[st,ed,type],...], hrs:[], brs:[], hr_br_time_split_point:[],
//   Apn_begins:[], Apn_lens:[], off_periods:[], moving_array, etc.
// ─────────────────────────────────────────────────────────────────────────────

const card = {
  background: C.card, border: `0.5px solid ${C.border}`,
  borderRadius: 14, padding: "16px 20px",
};

const sectionTitle = { fontSize: 13, fontWeight: 600, marginBottom: 12 };

// Hecaray stage type → label/color  (1=清醒 2=眼动 3=浅睡 4=深睡)
const H_STAGE = {
  1: { label: "清醒", color: C.amber },
  2: { label: "眼动 (REM)", color: C.blue },
  3: { label: "浅睡", color: "rgba(0,223,200,.55)" },
  4: { label: "深睡", color: C.purple },
};

// ── Time parsing (handles both "YYYY-MM-DD HH:MM:SS" strings and unix timestamps) ──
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

function fmtDur(mins) {
  if (mins == null || isNaN(mins)) return "--";
  const h = Math.floor(mins / 60), m = Math.round(mins % 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function scoreColor(s) {
  return s >= 80 ? C.green : s >= 65 ? C.teal : s >= 50 ? C.amber : C.red;
}

function respLabel(s) {
  if (s >= 86) return { t: "呼吸优秀", c: C.green };
  if (s >= 71) return { t: "呼吸正常", c: C.green };
  if (s >= 51) return { t: "呼吸暂停偶发", c: C.amber };
  if (s >= 31) return { t: "呼吸暂停较多", c: C.amber };
  return { t: "呼吸暂停非常多", c: C.red };
}

function ahiLabel(v) {
  if (v <= 5) return { t: "正常", c: C.green };
  if (v <= 15) return { t: "轻度", c: C.amber };
  if (v <= 30) return { t: "中度", c: C.red };
  return { t: "重度", c: C.red };
}

// ─────────────────────────────────────────────────────────────────────────────
export default function HecaraySleepReport({ data: rawData }) {
  const [showRaw, setShowRaw] = useState(false);
  const [hoverStage, setHoverStage] = useState(null);

  // ── Normalize: handle both flat dailyreport and nested fullreport ──────────
  const sleep    = rawData.SleepData  || rawData;
  const timeData = rawData.TimeData   || null;
  const rateData = rawData.RateData   || null;
  const apneaD   = rawData.ApneaData  || null;
  const plusData = rawData.PlusData   || null;
  const dcgData  = rawData.DcgData    || null;
  const motionD  = rawData.MotionData || null;
  const offbedD  = rawData.OffbedData || null;

  // ── Field accessors (flat dailyreport OR nested SleepData) ────────────────
  const gotobed   = sleep.gotobed_time  ?? sleep.go_to_bed_time;
  const getoffbed = sleep.getoffbed_time ?? sleep.getup_time;
  const sleepTime = sleep.sleep_time;
  const wakeTime  = sleep.wake_time;
  const date      = sleep.date;
  const deviceName = sleep.device_name || sleep.device_id;

  const bedDur     = +(sleep.bed_duration ?? 0);
  const asleepDur  = +(sleep.asleep_duration ?? sleep.sleep_duration ?? 0);
  const deepDur    = +(sleep.deep_sleep_duration ?? sleep.deep_duration ?? 0);
  const lightDur   = +(sleep.light_sleep_duration ?? sleep.light_duration ?? 0);
  const awakeDur   = +(sleep.awake_duration ?? sleep.wake_duration ?? 0);
  const sleepScore = +(sleep.sleep_score ?? 0);
  const respScore  = +(sleep.respiration_score ?? 0);
  const heartHp    = +(plusData?.heart_hp ?? sleep.heart_hp ?? 0);
  const moodVal    = +(plusData?.mood     ?? sleep.mood     ?? 0);
  const tiredVal   = +(plusData?.tiredness ?? sleep.tiredness ?? 0);
  const anxietyIdx = +(sleep.anxiety_index ?? 0);
  const apneaNum   = +(sleep.apnea_num ?? 0);
  const apneaMax   = +(sleep.apnea_duration_max ?? 0);
  const apneaAvg   = +(sleep.apnea_duration_average ?? 0);
  const ambulNum   = +(sleep.ambulation_num ?? 0);
  const latency    = sleep.sleep_latency != null ? +sleep.sleep_latency : minsBetween(gotobed, sleepTime);
  const efficiency = sleep.sleep_efficiency != null ? +sleep.sleep_efficiency : (bedDur > 0 ? ((asleepDur / bedDur) * 100) : null);
  const sleepValid = sleep.sleep_valid;
  const onbedValid = sleep.Onbed_valid;
  const aFibRisk   = sleep.atrial_fibrillation_risk;
  const pneuRisk   = sleep.pneumonia_risk;
  const apnRisk    = sleep.apnea_risk;

  // ── AHI ────────────────────────────────────────────────────────────────────
  const ahi = sleep.AHI != null ? +sleep.AHI : (
    sleep.ahi != null ? +sleep.ahi : (
      asleepDur > 0 ? (apneaNum / (asleepDur / 60)) : 0
    )
  );

  // ── REM duration ──────────────────────────────────────────────────────────
  const remDur = useMemo(() => {
    // From TimeData.types + time_splits
    if (timeData?.types && timeData?.time_splits) {
      let total = 0;
      for (let i = 0; i < timeData.types.length && i < timeData.time_splits.length - 1; i++) {
        if (+timeData.types[i] === 2) {
          const d = minsBetween(timeData.time_splits[i], timeData.time_splits[i + 1]);
          if (d != null) total += d;
        }
      }
      if (total > 0) return total;
    }
    // From flat stages tuples
    const stages = rawData.stages;
    if (Array.isArray(stages) && stages.length > 0) {
      let total = 0;
      for (const seg of stages) {
        if (Array.isArray(seg) && seg.length >= 3 && +seg[2] === 2) {
          const d = minsBetween(seg[0], seg[1]);
          if (d != null) total += d;
        }
      }
      if (total > 0) return total;
    }
    // Fallback
    const rem = asleepDur - deepDur - lightDur;
    return rem > 0 ? rem : 0;
  }, [timeData, rawData.stages, asleepDur, deepDur, lightDur]);

  // ── Sleep stages for hypnogram ─────────────────────────────────────────────
  const stageSegments = useMemo(() => {
    // From TimeData (types + time_splits arrays)
    if (timeData?.types && timeData?.time_splits) {
      const { types, time_splits } = timeData;
      return types.map((type, i) => ({
        type: +type,
        start: time_splits[i],
        end: time_splits[i + 1] || time_splits[i],
        startHH: toTimeStr(time_splits[i]),
        endHH: toTimeStr(time_splits[i + 1] || time_splits[i]),
      }));
    }
    // From flat stages tuples
    const stages = rawData.stages;
    if (Array.isArray(stages) && stages.length > 0) {
      return stages.map(seg => ({
        type: +seg[2],
        start: seg[0],
        end: seg[1],
        startHH: toTimeStr(seg[0]),
        endHH: toTimeStr(seg[1]),
      }));
    }
    return [];
  }, [timeData, rawData.stages]);

  // Stage duration summary
  const stageSummary = useMemo(() => {
    const dur = { 1: 0, 2: 0, 3: 0, 4: 0 };
    stageSegments.forEach(s => {
      const d = minsBetween(s.start, s.end);
      if (d != null) dur[s.type] = (dur[s.type] || 0) + d;
    });
    return dur;
  }, [stageSegments]);

  // ── Timeline origin ────────────────────────────────────────────────────────
  const origin = useMemo(() => {
    return timeToMins(gotobed) ?? timeToMins(sleepTime) ?? 0;
  }, [gotobed, sleepTime]);

  const timelineEnd = useMemo(() => {
    const m = timeToMins(getoffbed) ?? timeToMins(wakeTime);
    if (m == null) return origin + 480;
    return m < origin ? m + 24 * 60 : m;
  }, [getoffbed, wakeTime, origin]);

  const totalMins = Math.max(1, timelineEnd - origin);

  // ── Heart / breath rate chart data ─────────────────────────────────────────
  const hrsArr     = rateData?.hrs ?? rawData.hrs ?? [];
  const brsArr     = rateData?.brs ?? rawData.brs ?? [];
  const rateSplits = rateData?.time_splits ?? rawData.hr_br_time_split_point ?? [];

  const rateChartData = useMemo(() => {
    if (!Array.isArray(hrsArr) || hrsArr.length === 0) return [];
    return hrsArr.map((hr, i) => ({
      time: rateSplits?.[i] != null ? toTimeStr(rateSplits[i]) : `#${i + 1}`,
      hr: hr ?? null,
      br: brsArr?.[i] ?? null,
    }));
  }, [hrsArr, brsArr, rateSplits]);

  // ── Apnea events ───────────────────────────────────────────────────────────
  const apneaEvents = useMemo(() => {
    // From ApneaData
    if (apneaD?.time_splits) {
      return apneaD.time_splits.map((t, i) => ({
        time: t, hhmm: toTimeStr(t), len: apneaD.lens?.[i] || 0,
      }));
    }
    // From flat fields
    const begins = rawData.Apn_begins;
    const lens = rawData.Apn_lens;
    if (!Array.isArray(begins)) return [];
    return begins.map((t, i) => ({
      time: t, hhmm: toTimeStr(t), len: lens?.[i] || 0,
    }));
  }, [apneaD, rawData.Apn_begins, rawData.Apn_lens]);

  // ── Off-bed events ─────────────────────────────────────────────────────────
  const offbedEvents = useMemo(() => {
    // From OffbedData
    if (offbedD?.offbed_starts) {
      return offbedD.offbed_starts.map((s, i) => ({
        start: s, startHH: toTimeStr(s),
        end: offbedD.offbed_ends?.[i], endHH: toTimeStr(offbedD.offbed_ends?.[i]),
        dur: minsBetween(s, offbedD.offbed_ends?.[i]),
      }));
    }
    // From flat off_periods
    const periods = rawData.off_periods;
    if (!Array.isArray(periods)) return [];
    return periods.map(p => ({
      start: p[0], startHH: toTimeStr(p[0]),
      end: p[1], endHH: toTimeStr(p[1]),
      dur: minsBetween(p[0], p[1]),
    }));
  }, [offbedD, rawData.off_periods]);

  // ── Motion ─────────────────────────────────────────────────────────────────
  const movingStr = motionD?.moving_info || rawData.moving_array || "";
  const motionInfo = useMemo(() => {
    if (!movingStr || typeof movingStr !== "string") return null;
    const total = movingStr.length;
    const moves = (movingStr.match(/[12]/g) || []).length;
    const turns = (movingStr.match(/2/g) || []).length;
    const moveIdx = total > 0 ? ((moves / total) * 60).toFixed(1) : "0";
    return { total, moves, turns, moveIdx };
  }, [movingStr]);

  // ── HRV ────────────────────────────────────────────────────────────────────
  const hrvData = [
    { label: "SDNN",   val: dcgData?.sdnn      ?? rawData.sdnn,      unit: "ms", desc: "RR间期标准差" },
    { label: "RMSSD",  val: dcgData?.rmssd      ?? rawData.rmssd,     unit: "ms", desc: "相邻RR间期差值均方根" },
    { label: "pNN50",  val: dcgData?.pnn50      ?? rawData.pnn50,     unit: "%",  desc: "RR间期差>50ms占比" },
    { label: "RR均值", val: dcgData?.rr_period  ?? rawData.rr_period, unit: "ms", desc: "平均RR间期" },
    { label: "HRV",    val: rawData.hrv,                               unit: "ms", desc: "心率变异性" },
  ].filter(d => d.val != null);

  // HR/BR stats
  const hrStats = { min: +(plusData?.min_hr ?? sleep.min_hr ?? (hrsArr.length ? Math.min(...hrsArr) : 0)), avg: +(plusData?.ave_hr ?? sleep.ave_hr ?? (hrsArr.length ? Math.round(hrsArr.reduce((a, b) => a + b, 0) / hrsArr.length) : 0)), max: +(plusData?.max_hr ?? sleep.max_hr ?? (hrsArr.length ? Math.max(...hrsArr) : 0)) };
  const brStats = { min: +(sleep.min_br ?? (brsArr.length ? Math.min(...brsArr) : 0)), avg: +(plusData?.ave_br ?? sleep.ave_br ?? (brsArr.length ? Math.round(brsArr.reduce((a, b) => a + b, 0) / brsArr.length) : 0)), max: +(sleep.max_br ?? (brsArr.length ? Math.max(...brsArr) : 0)) };

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div style={{ ...card, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 700, color: C.teal }}>Hecaray 睡眠报告</div>
          <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>
            {date || "—"} · 设备 {deviceName || "—"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {onbedValid != null && (
            <span style={{
              padding: "3px 10px", borderRadius: 6, fontSize: 10, fontWeight: 600,
              background: (+onbedValid ? C.green : C.red) + "22",
              border: "0.5px solid " + (+onbedValid ? C.green : C.red) + "44",
              color: +onbedValid ? C.green : C.red,
            }}>
              在床{+onbedValid ? "有效" : "无效"}
            </span>
          )}
          {sleepValid != null && (
            <span style={{
              padding: "3px 10px", borderRadius: 6, fontSize: 10, fontWeight: 600,
              background: (+sleepValid ? C.green : C.red) + "22",
              border: "0.5px solid " + (+sleepValid ? C.green : C.red) + "44",
              color: +sleepValid ? C.green : C.red,
            }}>
              睡眠{+sleepValid ? "有效" : "无效"}
            </span>
          )}
        </div>
      </div>

      {/* ── Score Overview ─────────────────────────────────────────────────── */}
      <div style={{ display: "flex", gap: 12, alignItems: "stretch" }}>
        <div style={{ ...card, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, minWidth: 170 }}>
          <ScoreRing score={sleepScore} />
          <div style={{ fontSize: 12, fontWeight: 600, color: scoreColor(sleepScore) }}>睡眠总评分</div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10, flex: 1 }}>
          {respScore > 0 && <Pill label="呼吸评分" val={respScore} color={respLabel(respScore).c} unit="/100" />}
          {heartHp > 0 && <Pill label="心脏健康" val={heartHp} color={scoreColor(heartHp)} unit="/100" />}
          {moodVal > 0 && <Pill label="心情指数" val={moodVal} color={scoreColor(moodVal)} unit="/100" />}
          {tiredVal > 0 && <Pill label="疲劳缓解" val={tiredVal} color={scoreColor(tiredVal)} unit="/100" />}
          {anxietyIdx > 0 && <Pill label="焦虑指数" val={anxietyIdx} color={anxietyIdx > 70 ? C.red : anxietyIdx > 40 ? C.amber : C.green} unit="/100" />}
          {aFibRisk != null && <Pill label="房颤风险" val={+aFibRisk} color={+aFibRisk > 0 ? C.red : C.green} />}
          {pneuRisk != null && <Pill label="肺炎风险" val={+pneuRisk} color={+pneuRisk > 0 ? C.red : C.green} />}
          {apnRisk != null && <Pill label="呼吸暂停风险" val={+apnRisk} color={+apnRisk > 0 ? C.amber : C.green} />}
        </div>
      </div>

      {/* ── Duration + Time Points ─────────────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div style={card}>
          <div style={sectionTitle}>睡眠时长分布</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[
              { l: "卧床时长", v: fmtDur(bedDur), c: C.muted },
              { l: "睡眠时长", v: fmtDur(asleepDur), c: C.teal },
              { l: "深度睡眠", v: fmtDur(deepDur), c: C.purple, pct: asleepDur > 0 ? "(" + Math.round(deepDur / asleepDur * 100) + "%)" : "" },
              { l: "浅度睡眠", v: fmtDur(lightDur), c: C.green, pct: asleepDur > 0 ? "(" + Math.round(lightDur / asleepDur * 100) + "%)" : "" },
              { l: "REM 眼动", v: fmtDur(remDur), c: C.blue, pct: asleepDur > 0 ? "(" + Math.round(remDur / asleepDur * 100) + "%)" : "" },
              { l: "清醒时长", v: fmtDur(awakeDur), c: C.amber },
            ].map(({ l, v, c, pct: p }) => (
              <div key={l} style={{ background: C.surface, borderRadius: 8, padding: "9px 12px" }}>
                <div style={{ fontSize: 10, color: C.muted, marginBottom: 2 }}>{l}</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: c, fontFamily: "monospace" }}>
                  {v}<span style={{ fontSize: 10, fontWeight: 400, color: C.muted, marginLeft: 3 }}>{p}</span>
                </div>
              </div>
            ))}
          </div>
          {asleepDur > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ display: "flex", height: 8, borderRadius: 4, overflow: "hidden" }}>
                {[
                  { dur: deepDur, c: C.purple },
                  { dur: lightDur, c: "rgba(0,223,200,.55)" },
                  { dur: remDur, c: C.blue },
                  { dur: awakeDur, c: C.amber },
                ].map(({ dur, c }, i) => (
                  <div key={i} style={{
                    width: (dur / (asleepDur + awakeDur)) * 100 + "%",
                    background: c, transition: "width .5s",
                  }} />
                ))}
              </div>
              <div style={{ display: "flex", gap: 12, marginTop: 6 }}>
                {[{ l: "深睡", c: C.purple }, { l: "浅睡", c: "rgba(0,223,200,.55)" }, { l: "REM", c: C.blue }, { l: "清醒", c: C.amber }].map(({ l, c }) => (
                  <div key={l} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: c, display: "inline-block" }} />
                    <span style={{ fontSize: 10, color: C.muted }}>{l}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div style={card}>
          <div style={sectionTitle}>关键时间点</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[
              { l: "上床时间", v: toTimeStr(gotobed), c: C.muted },
              { l: "入睡时间", v: toTimeStr(sleepTime), c: C.teal },
              { l: "醒来时间", v: toTimeStr(wakeTime), c: C.teal },
              { l: "起床时间", v: toTimeStr(getoffbed), c: C.muted },
            ].map(({ l, v, c }) => (
              <div key={l} style={{ background: C.surface, borderRadius: 8, padding: "9px 12px" }}>
                <div style={{ fontSize: 10, color: C.muted, marginBottom: 2 }}>{l}</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: c, fontFamily: "monospace", letterSpacing: 1 }}>{v}</div>
              </div>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 8 }}>
            <div style={{ background: C.surface, borderRadius: 8, padding: "9px 12px" }}>
              <div style={{ fontSize: 10, color: C.muted, marginBottom: 2 }}>入睡潜伏期</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: latency > 30 ? C.amber : C.green, fontFamily: "monospace" }}>
                {latency != null ? latency + " 分钟" : "--"}
              </div>
            </div>
            <div style={{ background: C.surface, borderRadius: 8, padding: "9px 12px" }}>
              <div style={{ fontSize: 10, color: C.muted, marginBottom: 2 }}>睡眠效率</div>
              <div style={{ fontSize: 15, fontWeight: 700, color: efficiency != null && +efficiency >= 85 ? C.green : C.amber, fontFamily: "monospace" }}>
                {efficiency != null ? (+efficiency).toFixed(1) + "%" : "--"}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Sleep Stage Hypnogram ──────────────────────────────────────────── */}
      {stageSegments.length > 0 && (
        <div style={card}>
          <div style={sectionTitle}>睡眠分期图</div>
          <div style={{ fontSize: 11, color: C.muted, marginBottom: 10 }}>
            {toTimeStr(gotobed)} → {toTimeStr(getoffbed)} · 共 {stageSegments.length} 段
          </div>
          <div style={{ position: "relative", height: 70, minWidth: 440, marginBottom: 4 }}>
            {stageSegments.map((seg, i) => {
              const sMins = timeToMins(seg.start);
              const eMinsRaw = timeToMins(seg.end);
              if (sMins == null || eMinsRaw == null) return null;
              let sM = sMins < origin ? sMins + 24 * 60 : sMins;
              let eM = eMinsRaw < origin ? eMinsRaw + 24 * 60 : eMinsRaw;
              const left = Math.max(0, ((sM - origin) / totalMins) * 100);
              const width = Math.max(0.5, ((eM - sM) / totalMins) * 100);
              const h = H_STAGE[seg.type] || { label: "?", color: C.muted };
              const isHov = hoverStage === i;
              return (
                <div key={i}
                  title={h.label + " " + seg.startHH + "–" + seg.endHH}
                  onMouseEnter={() => setHoverStage(i)}
                  onMouseLeave={() => setHoverStage(null)}
                  style={{
                    position: "absolute", top: 12, height: 46,
                    left: left + "%", width: width + "%",
                    background: h.color, opacity: isHov ? 1 : 0.85,
                    borderRadius: 3, cursor: "default", transition: "opacity .15s",
                  }}
                />
              );
            })}
            {apneaEvents.map((ev, i) => {
              const m = timeToMins(ev.time);
              if (m == null) return null;
              let adj = m < origin ? m + 24 * 60 : m;
              const pos = ((adj - origin) / totalMins) * 100;
              if (pos < 0 || pos > 100) return null;
              return (
                <div key={"apn-" + i}>
                  <div style={{ position: "absolute", left: pos + "%", top: 12, width: 1.5, height: 46, background: C.red, opacity: 0.6, transform: "translateX(-50%)", pointerEvents: "none" }} />
                  <div title={"呼吸暂停 " + ev.hhmm + " (" + ev.len + "秒)"}
                    style={{
                      position: "absolute", left: pos + "%", top: 0,
                      transform: "translateX(-50%) rotate(45deg)",
                      width: 10, height: 10, background: C.red,
                      border: "2px solid rgba(255,255,255,.85)",
                      borderRadius: 2, cursor: "pointer",
                      boxShadow: ["0 0 6px", C.red + "77"].join(" "),
                      zIndex: 10,
                    }}
                  />
                </div>
              );
            })}
          </div>
          <div style={{ position: "relative", height: 16, minWidth: 440 }}>
            {Array.from({ length: Math.min(Math.ceil(totalMins / 60) + 1, 14) }, (_, h) => {
              const pos = (h * 60 / totalMins) * 100;
              if (pos > 100) return null;
              const baseH = Math.floor(origin / 60), baseM = origin % 60;
              const hh = ((baseH + Math.floor((baseM + h * 60) / 60)) % 24);
              const mm = (baseM + h * 60) % 60;
              const label = String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0");
              const transform = pos <= 1 ? "translateX(0)" : pos >= 99 ? "translateX(-100%)" : "translateX(-50%)";
              return <span key={h} style={{ position: "absolute", left: pos + "%", fontSize: 9, color: C.muted, transform: transform, whiteSpace: "nowrap" }}>{label}</span>;
            })}
          </div>
          <div style={{ display: "flex", gap: 14, marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
            {Object.entries(H_STAGE).map(([k, v]) => (
              <div key={k} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: v.color, display: "inline-block" }} />
                <span style={{ fontSize: 10, color: C.muted }}>{v.label}</span>
                <span style={{ fontSize: 10, color: C.muted, fontFamily: "monospace" }}>({Math.round(stageSummary[k] || 0)}m)</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Heart Rate + Breath Rate ───────────────────────────────────────── */}
      {rateChartData.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div style={card}>
            <div style={sectionTitle}>整晚心率</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6, marginBottom: 10 }}>
              {[
                { l: "最低", v: hrStats.min, c: C.blue },
                { l: "平均", v: hrStats.avg, c: C.green },
                { l: "最高", v: hrStats.max, c: C.red },
              ].map(({ l, v, c }) => (
                <div key={l} style={{ background: C.surface, borderRadius: 7, padding: "6px 10px", textAlign: "center" }}>
                  <div style={{ fontSize: 10, color: C.muted }}>{l}</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: c, fontFamily: "monospace" }}>{v}</div>
                </div>
              ))}
            </div>
            <ResponsiveContainer width="100%" height={130}>
              <AreaChart data={rateChartData} margin={{ top: 4, right: 4, left: -26, bottom: 0 }}>
                <defs>
                  <linearGradient id="hrGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={C.green} stopOpacity={.3} />
                    <stop offset="95%" stopColor={C.green} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={C.hint} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="time" tick={{ fill: C.muted, fontSize: 8 }} tickLine={false} interval={Math.floor(rateChartData.length / 6)} />
                <YAxis tick={{ fill: C.muted, fontSize: 8 }} tickLine={false} domain={["auto", "auto"]} />
                <Tooltip content={<DarkTip />} />
                <Area type="monotone" dataKey="hr" name="心率" stroke={C.green} fill="url(#hrGrad)" strokeWidth={1.2} dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div style={card}>
            <div style={sectionTitle}>整晚呼吸率</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 6, marginBottom: 10 }}>
              {[
                { l: "最低", v: brStats.min, c: C.blue },
                { l: "平均", v: brStats.avg, c: C.teal },
                { l: "最高", v: brStats.max, c: C.red },
              ].map(({ l, v, c }) => (
                <div key={l} style={{ background: C.surface, borderRadius: 7, padding: "6px 10px", textAlign: "center" }}>
                  <div style={{ fontSize: 10, color: C.muted }}>{l}</div>
                  <div style={{ fontSize: 16, fontWeight: 700, color: c, fontFamily: "monospace" }}>{v}</div>
                </div>
              ))}
            </div>
            <ResponsiveContainer width="100%" height={130}>
              <AreaChart data={rateChartData} margin={{ top: 4, right: 4, left: -26, bottom: 0 }}>
                <defs>
                  <linearGradient id="brGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={C.teal} stopOpacity={.3} />
                    <stop offset="95%" stopColor={C.teal} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={C.hint} strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="time" tick={{ fill: C.muted, fontSize: 8 }} tickLine={false} interval={Math.floor(rateChartData.length / 6)} />
                <YAxis tick={{ fill: C.muted, fontSize: 8 }} tickLine={false} domain={["auto", "auto"]} />
                <Tooltip content={<DarkTip />} />
                <Area type="monotone" dataKey="br" name="呼吸" stroke={C.teal} fill="url(#brGrad)" strokeWidth={1.2} dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* ── AHI + Apnea + Off-bed ──────────────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
        <div style={card}>
          <div style={sectionTitle}>AHI 呼吸紊乱指数</div>
          <div style={{ textAlign: "center", marginBottom: 8 }}>
            <div style={{ fontSize: 42, fontWeight: 700, color: ahiLabel(ahi).c, fontFamily: "monospace" }}>
              {ahi.toFixed(1)}
            </div>
            <div style={{
              display: "inline-block", padding: "3px 12px", borderRadius: 6, fontSize: 12, fontWeight: 600,
              background: ahiLabel(ahi).c + "22",
              border: "0.5px solid " + ahiLabel(ahi).c + "44",
              color: ahiLabel(ahi).c,
            }}>
              {ahiLabel(ahi).t}
            </div>
          </div>
          <div style={{ fontSize: 10, color: C.muted, textAlign: "center" }}>
            每小时呼吸暂停次数
          </div>
          <div style={{ marginTop: 10, display: "flex", height: 6, borderRadius: 3, overflow: "hidden" }}>
            <div style={{ flex: 5, background: C.green, opacity: 0.5 }} />
            <div style={{ flex: 10, background: C.amber, opacity: 0.5 }} />
            <div style={{ flex: 15, background: C.red, opacity: 0.4 }} />
            <div style={{ flex: 70, background: C.red, opacity: 0.2 }} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 8, color: C.muted, marginTop: 2 }}>
            <span>0</span><span>5</span><span>15</span><span>30</span>
          </div>
        </div>

        <div style={card}>
          <div style={sectionTitle}>呼吸暂停事件</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginBottom: 10 }}>
            <div style={{ background: C.surface, borderRadius: 7, padding: "7px 10px" }}>
              <div style={{ fontSize: 10, color: C.muted }}>暂停次数</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: C.red, fontFamily: "monospace" }}>{apneaNum} 次</div>
            </div>
            <div style={{ background: C.surface, borderRadius: 7, padding: "7px 10px" }}>
              <div style={{ fontSize: 10, color: C.muted }}>最长暂停</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: C.red, fontFamily: "monospace" }}>{apneaMax} 秒</div>
            </div>
            <div style={{ background: C.surface, borderRadius: 7, padding: "7px 10px" }}>
              <div style={{ fontSize: 10, color: C.muted }}>平均暂停</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: C.amber, fontFamily: "monospace" }}>{apneaAvg} 秒</div>
            </div>
            <div style={{ background: C.surface, borderRadius: 7, padding: "7px 10px" }}>
              <div style={{ fontSize: 10, color: C.muted }}>呼吸评分</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: respLabel(respScore).c, fontFamily: "monospace" }}>{respScore}</div>
            </div>
          </div>
          {apneaEvents.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {apneaEvents.map((ev, i) => (
                <div key={i} style={{
                  display: "flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 6,
                  background: C.red + "0f", border: "0.5px solid " + C.red + "55",
                }}>
                  <span style={{ width: 6, height: 6, borderRadius: 1, background: C.red, transform: "rotate(45deg)", flexShrink: 0 }} />
                  <span style={{ fontSize: 11, fontFamily: "monospace", color: C.red, fontWeight: 600 }}>{ev.hhmm}</span>
                  <span style={{ fontSize: 10, color: C.muted }}>{ev.len}秒</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div style={card}>
          <div style={sectionTitle}>离床事件</div>
          <div style={{ background: C.surface, borderRadius: 7, padding: "7px 10px", marginBottom: 10 }}>
            <div style={{ fontSize: 10, color: C.muted }}>离床次数</div>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.amber, fontFamily: "monospace" }}>{ambulNum} 次</div>
          </div>
          {offbedEvents.length > 0 ? offbedEvents.map((ev, i) => (
            <div key={i} style={{
              display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", marginBottom: 6,
              background: C.surface, borderRadius: 7, borderLeft: "2px solid " + C.amber + "44",
            }}>
              <span style={{ fontSize: 14, color: C.amber }}>↑</span>
              <div>
                <div style={{ fontSize: 12, fontFamily: "monospace", color: C.text }}>{ev.startHH} — {ev.endHH}</div>
                <div style={{ fontSize: 10, color: C.muted }}>持续 {ev.dur ?? "--"} 分钟</div>
              </div>
            </div>
          )) : (
            <div style={{ fontSize: 11, color: C.muted, textAlign: "center", padding: "10px 0" }}>无离床记录</div>
          )}
        </div>
      </div>

      {/* ── HRV + Motion ───────────────────────────────────────────────────── */}
      {(hrvData.length > 0 || motionInfo) && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {hrvData.length > 0 && (
            <div style={card}>
              <div style={sectionTitle}>心率变异性 (HRV)</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8 }}>
                {hrvData.map(({ label, val, unit, desc }) => (
                  <div key={label} style={{ background: C.surface, borderRadius: 8, padding: "9px 12px" }}>
                    <div style={{ fontSize: 10, color: C.muted, marginBottom: 2 }}>{label}</div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: C.purple, fontFamily: "monospace" }}>
                      {val}<span style={{ fontSize: 10, fontWeight: 400, color: C.muted, marginLeft: 3 }}>{unit}</span>
                    </div>
                    <div style={{ fontSize: 9, color: C.muted, marginTop: 2 }}>{desc}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {motionInfo && (
            <div style={card}>
              <div style={sectionTitle}>体动分析</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8, marginBottom: 10 }}>
                <div style={{ background: C.surface, borderRadius: 8, padding: "9px 12px" }}>
                  <div style={{ fontSize: 10, color: C.muted }}>体动次数</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: C.blue, fontFamily: "monospace" }}>{motionInfo.moves}</div>
                </div>
                <div style={{ background: C.surface, borderRadius: 8, padding: "9px 12px" }}>
                  <div style={{ fontSize: 10, color: C.muted }}>翻身次数</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: C.amber, fontFamily: "monospace" }}>{motionInfo.turns}</div>
                </div>
                <div style={{ background: C.surface, borderRadius: 8, padding: "9px 12px" }}>
                  <div style={{ fontSize: 10, color: C.muted }}>体动指数</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: C.teal, fontFamily: "monospace" }}>{motionInfo.moveIdx}<span style={{ fontSize: 10, color: C.muted, marginLeft: 2 }}>/h</span></div>
                </div>
                <div style={{ background: C.surface, borderRadius: 8, padding: "9px 12px" }}>
                  <div style={{ fontSize: 10, color: C.muted }}>记录时长</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: C.muted, fontFamily: "monospace" }}>{motionInfo.total}<span style={{ fontSize: 10, color: C.muted, marginLeft: 2 }}>min</span></div>
                </div>
              </div>
              <div style={{ fontSize: 10, color: C.muted, marginBottom: 4 }}>体动时间线 (0=静 · 1=动 · 2=翻身)</div>
              <div style={{ display: "flex", height: 16, borderRadius: 4, overflow: "hidden" }}>
                {(movingStr || "").split("").map((ch, i) => {
                  const n = +ch;
                  return <div key={i} style={{
                    flex: 1, minWidth: 1,
                    background: n === 0 ? C.hint : n === 1 ? C.blue + "88" : C.amber + "aa",
                  }} />;
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Raw JSON toggle ────────────────────────────────────────────────── */}
      <div style={card}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ fontSize: 11, color: C.muted }}>原始 JSON 响应</div>
          <button onClick={() => setShowRaw(v => !v)} style={{
            padding: "5px 12px", borderRadius: 6, fontSize: 11, cursor: "pointer",
            background: showRaw ? C.amber + "22" : "transparent",
            border: showRaw ? "0.5px solid " + C.amber : "0.5px solid " + C.border,
            color: showRaw ? C.amber : C.muted,
          }}>
            {showRaw ? "隐藏" : "显示"}
          </button>
        </div>
        {showRaw && (
          <pre style={{
            background: C.surface, border: "0.5px solid " + C.border, borderRadius: 8,
            padding: 12, fontSize: 10, color: C.text, overflow: "auto",
            maxHeight: 400, fontFamily: "monospace", lineHeight: 1.5, margin: "10px 0 0",
          }}>
            {JSON.stringify(rawData, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}
