import { useState, useEffect, useRef, useCallback } from "react";
import { getSleepReport, getSleepHistory, getApiStatus } from "./qinglanApi";

import { C } from "./constants";
import { avgArr, sColor, ahiSev, toHM, pct, safeTime, addMins, downsample, normalizeReportData } from "./utils";
import { genToday, genHistory } from "./mockData";
import DatePicker from "./components/DatePicker";
import { ScoreRing, Pill } from "./components/primitives";
import AhiGauge from "./components/AhiGauge";

import TodayTab   from "./tabs/TodayTab";
import AITab      from "./tabs/AITab";
import HistoryTab from "./tabs/HistoryTab";
import HecarayTab from "./tabs/HecarayTab";
import CompareTab from "./tabs/CompareTab";

// ─────────────────────────────────────────────────────────────────────────────
// SleepReport — root component
// ─────────────────────────────────────────────────────────────────────────────
export default function SleepReport({ uid: propUid, onBack }) {
  // ── UI state ──────────────────────────────────────────────────────────────
  const [uid,     setUid]     = useState(propUid || "FDFC9B1C9583");
  const [date,    setDate]    = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const [version,  setVersion]  = useState("2.1");   // "2.0" | "2.1"
  const [showCfg,  setShowCfg]  = useState(false);
  const [tab,      setTab]      = useState("today");

  // ── AI state ──────────────────────────────────────────────────────────────
  const [aiText, setAiText] = useState("");
  const [aiLoad, setAiLoad] = useState(false);
  const [aiDone, setAiDone] = useState(false);
  const aiRef = useRef(null);

  // ── Data state (start with mock, overwritten by real API if configured) ───
  const [today,       setToday]       = useState(() => genToday("2.1"));
  const [history,     setHistory]     = useState(genHistory);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError,   setDataError]   = useState(null);

  // ── Rate-limit tracking (API: 20 calls / 10 s) ───────────────────────────
  const [rateLimited,   setRateLimited]   = useState(false);
  const rateLimitTimer  = useRef(null);
  const [apiConfigured] = useState(() => getApiStatus().configured);

  // ── Auto-scroll AI output ─────────────────────────────────────────────────
  useEffect(() => { if (aiRef.current) aiRef.current.scrollTop = aiRef.current.scrollHeight; }, [aiText]);

  // ── Cleanup on unmount ───────────────────────────────────────────────────
  useEffect(() => () => clearTimeout(rateLimitTimer.current), []);

  // ── Fetch today's sleep report ───────────────────────────────────────────
  // API body: { uids: [uid], date, version? }  (note: uids is an array, not scalar uid)
  const fetchToday = useCallback(async () => {
    if (!apiConfigured) return;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      console.warn("[SleepReport] Invalid date, skipping fetch"); return;
    }
    setDataLoading(true);
    setDataError(null);
    try {
      const data = await getSleepReport(uid, date, version);
      if (data) setToday({ ...normalizeReportData(data), version });
    } catch (err) {
      if (err.message?.includes("429") || /rate.?limit|限制|频繁/i.test(err.message || "")) {
        setRateLimited(true);
        clearTimeout(rateLimitTimer.current);
        rateLimitTimer.current = setTimeout(() => setRateLimited(false), 60_000);
      }
      console.warn("[SleepReport] Failed to load today's report, using mock:", err.message);
      setDataError(err.message);
    } finally {
      setDataLoading(false);
    }
  }, [uid, date, version, apiConfigured]);

  // ── Fetch 14-day history ─────────────────────────────────────────────────
  const fetchHistory = useCallback(async () => {
    if (!apiConfigured) return;
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      console.warn("[SleepReport] Invalid date, skipping history fetch"); return;
    }
    try {
      const data = await getSleepHistory(uid, date);
      if (Array.isArray(data) && data.length > 0) setHistory(data);
    } catch (err) {
      console.warn("[SleepReport] Failed to load history, using mock:", err.message);
    }
  }, [uid, date, apiConfigured]);

  // Initial load (once on mount)
  useEffect(() => {
    if (apiConfigured && date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      fetchToday(); fetchHistory();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-generate mock data when version changes (only when no real API)
  useEffect(() => { if (!apiConfigured) setToday(genToday(version)); }, [version, apiConfigured]);

  // ── Derived values ────────────────────────────────────────────────────────
  const sl      = today.sleepIndexCommonList || [];
  const getMin  = st => parseInt(sl.find(x => String(x.status) === st)?.value || "0");
  const remMin  = getMin("7") || today.eyeMovementVo?.totalDuration || 0;

  const last7   = history.slice(-7);
  const a7s     = Math.round(avgArr(last7.map(x => x.score)));
  const a30s    = Math.round(avgArr(history.map(x => x.score)));
  const a30eff  = avgArr(history.map(x => x.sleepEfficiency)).toFixed(1);
  const a30ahi  = avgArr(history.map(x => x.ahi)).toFixed(1);

  const breathChart = downsample(today.breathRateVo?.dataList || [], 130)
    .map(({ i, v }) => ({ t: addMins(today.getBedIdx || "22:00", Math.round(i)), v }));
  const heartChart  = downsample(today.heartRateVo?.dataList  || [], 130)
    .map(({ i, v }) => ({ t: addMins(today.getBedIdx || "22:00", Math.round(i)), v }));

  // Append today's data point to the history chart
  const histChart = [
    ...history,
    {
      label: "今日", score: today.score, total: +today.sleepTotalTime,
      deep: getMin("0"), rem: remMin, light: getMin("1"),
      ahi: parseFloat(today.ahi || "0"),
      sleepEfficiency: today.sleepEfficiency,
      breath: today.breathRateVo?.avg,
      heart:  today.heartRateVo?.avg,
      events: today.alarmEvents?.length || 0,
    },
  ];

  // ── AI streaming (AntAngel 安诊儿 via local proxy) ────────────────────────
  async function runAI() {
    if (aiLoad) return;
    setAiLoad(true); setAiText(""); setAiDone(false);
    try {
      const res = await fetch("/api/sleep/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ today, history }),
      });
      // Surface HTTP errors immediately (backend may return 500 JSON instead of SSE)
      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`后端错误 ${res.status}: ${errText.slice(0, 200)}`);
      }
      const reader = res.body.getReader(), dec = new TextDecoder(); let buf = "";
      while (true) {
        const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n"); buf = lines.pop() || "";
        for (const line of lines) {
          if (!line.startsWith("data:")) continue;
          const raw = line.slice(5).trim(); if (raw === "[DONE]") break;
          try {
            const j = JSON.parse(raw);
            if (j.error) { setAiText(p => p + `\n⚠️ ${j.error}`); break; }
            // OpenAI SSE format: choices[0].delta.content
            const delta = j.choices?.[0]?.delta?.content;
            if (delta) setAiText(p => p + delta);
          } catch {
            console.warn("[SSE] skip malformed:", raw.slice(0, 200));
          }
        }
      }
      setAiDone(true);
    } catch (e) {
      console.error("[runAI]", e);
      setAiText(`⚠️ 分析失败: ${e.message}`);
      setAiDone(true);
    }
    setAiLoad(false);
  }

  // ── Date picker bounds (last 30 days) ─────────────────────────────────────
  const now    = new Date();
  const pad    = n => n < 10 ? "0" + n : n;
  const maxDate = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const minD   = new Date(now); minD.setMonth(minD.getMonth() - 1);
  const minDate = `${minD.getFullYear()}-${pad(minD.getMonth() + 1)}-${pad(minD.getDate())}`;

  const TABS = [{ k: "today", l: "今日详情" }, { k: "ai", l: "AI 深度分析" }, { k: "history", l: "14天趋势" }, { k: "hecaray", l: "Hecaray 报告" }, { k: "compare", l: "对比分析" }];

  // ─────────────────────────────────────────────────────────────────────────
  return (
    <div style={{ background: C.bg, fontFamily: "system-ui,-apple-system,sans-serif", color: C.text, padding: "18px 16px 36px" }}>

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {onBack && (
            <button onClick={onBack} style={{
              background: C.tealF, border: `0.5px solid ${C.teal}`,
              color: C.teal, borderRadius: 8, padding: "7px 12px",
              fontSize: 12, cursor: "pointer", fontWeight: 600,
              display: "flex", alignItems: "center", gap: 4,
            }}>
              ← 返回
            </button>
          )}
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, display: "flex", alignItems: "center", gap: 8, letterSpacing: "-.3px" }}>
              <span style={{ width: 28, height: 28, borderRadius: 7, background: C.tealF, border: `0.5px solid ${C.teal}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>◎</span>
              睡眠健康管理系统
            </div>
            <div style={{ fontSize: 11, color: C.muted, marginTop: 3, marginLeft: 36 }}>
              AI 增强版 · 清澜毫米波雷达 · getSleepReport v{version} · {today.date}
              {version === "2.1" && <span style={{ marginLeft: 6, padding: "1px 6px", borderRadius: 4, background: C.blue + "22", border: `0.5px solid ${C.blue}44`, color: C.blue, fontSize: 10 }}>眼动详情</span>}
            </div>
          </div>
        </div>
        <button onClick={() => setShowCfg(s => !s)} style={{ background: showCfg ? C.tealF : "transparent", border: `0.5px solid ${showCfg ? C.teal : C.border}`, color: showCfg ? C.teal : C.muted, borderRadius: 8, padding: "7px 14px", fontSize: 12, cursor: "pointer" }}>
          ⚙ 设备配置
        </button>
      </div>

      {/* ── Status banners ───────────────────────────────────────────────── */}
      {!apiConfigured && (
        <div style={{ background: C.amberF, border: `0.5px solid ${C.amber}44`, borderRadius: 10, padding: "10px 14px", marginBottom: 12, fontSize: 12, color: C.amber }}>
          ⚠ API 未配置 — 当前显示模拟数据。请在环境变量中设置 REACT_APP_QINGLAN_APP_KEY 和 REACT_APP_QINGLAN_APP_SECRET。
        </div>
      )}
      {rateLimited && (
        <div style={{ background: C.redF, border: `0.5px solid ${C.red}44`, borderRadius: 10, padding: "10px 14px", marginBottom: 12, fontSize: 12, color: C.red }}>
          🚦 API 速率限制（20次/10秒）— 请稍等，60秒后自动恢复。已回退到模拟数据。
        </div>
      )}
      {apiConfigured && dataLoading && (
        <div style={{ background: C.tealF, border: `0.5px solid ${C.teal}44`, borderRadius: 10, padding: "10px 14px", marginBottom: 12, fontSize: 12, color: C.teal }}>
          ◎ 正在加载睡眠报告数据（v{version}）…
        </div>
      )}
      {apiConfigured && dataError && !dataLoading && !rateLimited && (
        <div style={{ background: C.redF, border: `0.5px solid ${C.red}44`, borderRadius: 10, padding: "10px 14px", marginBottom: 12, fontSize: 12, color: C.red }}>
          ✕ 数据加载失败: {dataError}（已回退到模拟数据）
        </div>
      )}

      {/* ── Config panel ─────────────────────────────────────────────────── */}
      {showCfg && (
        <div style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 11, color: C.muted, marginBottom: 4 }}>设备 UID</div>
              <input type="text" value={uid} onChange={e => setUid(e.target.value)}
                style={{ width: "100%", background: C.surface, border: `0.5px solid ${C.border}`, borderRadius: 7, padding: "7px 9px", fontSize: 12, color: C.text, outline: "none", boxSizing: "border-box" }} />
            </div>
            <div>
              <div style={{ fontSize: 11, color: C.muted, marginBottom: 4 }}>日期</div>
              <DatePicker value={date} onChange={setDate} min={minDate} max={maxDate} />
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, alignItems: "flex-end" }}>
            <div>
              <div style={{ fontSize: 11, color: C.muted, marginBottom: 4 }}>API 版本</div>
              <div style={{ display: "flex", gap: 6 }}>
                {["2.0", "2.1"].map(v => (
                  <button key={v} onClick={() => setVersion(v)} style={{ flex: 1, padding: "7px 0", borderRadius: 7, border: `0.5px solid ${version === v ? C.blue : C.border}`, background: version === v ? C.blue + "22" : "transparent", color: version === v ? C.blue : C.muted, fontSize: 12, cursor: "pointer", fontWeight: version === v ? 600 : 400 }}>
                    v{v}{v === "2.1" ? " 👁" : ""}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ fontSize: 10, color: C.muted, lineHeight: 1.7, padding: "4px 0" }}>
              <div style={{ color: C.blue, fontWeight: 600, marginBottom: 2 }}>v2.1 新增</div>
              <div>· uids[] 数组传参</div>
              <div>· 眼动周期详情</div>
            </div>
            <div style={{ fontSize: 10, color: C.muted, lineHeight: 1.7, padding: "4px 0" }}>
              <div style={{ color: C.amber, fontWeight: 600, marginBottom: 2 }}>速率限制</div>
              <div>· /report 20次/10秒</div>
              <div>· 历史报告保存14天</div>
            </div>
            {apiConfigured && (
              <div style={{ display: "flex", alignItems: "flex-end" }}>
                <button onClick={() => { fetchToday(); fetchHistory(); }} disabled={dataLoading || rateLimited}
                  style={{ width: "100%", background: C.tealF, border: `0.5px solid ${C.teal}`, color: C.teal, borderRadius: 7, padding: "7px 9px", fontSize: 12, cursor: (dataLoading || rateLimited) ? "not-allowed" : "pointer", opacity: (dataLoading || rateLimited) ? .6 : 1 }}>
                  {dataLoading ? "加载中…" : rateLimited ? "请稍等…" : "刷新数据"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Quick metric cards ────────────────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10, marginBottom: 12 }}>
        {[
          { label: "睡眠时长",  value: `${(+today.sleepTotalTime / 60).toFixed(1)} 小时`,  status: "合格",   color: C.green },
          { label: "夜间离床",  value: `${today.leaveBedCount} 次`,                         status: "合格",   color: C.green },
          { label: "深睡占比",  value: `${Math.round((getMin("0") / +today.sleepTotalTime) * 100)} %`, status: "合格", color: C.green },
          { label: "AHI 指数",  value: today.ahi,                                           status: "合格",   color: C.green },
          { label: "平均呼吸",  value: `${today.breathRateVo?.avg} 次/分钟`,                status: "呼吸正常", color: C.green },
          { label: "平均心率",  value: `${today.heartRateVo?.avg} 次/分钟`,                 status: "心率正常", color: C.green },
        ].map(({ label, value, status, color }) => (
          <div key={label} style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 10, padding: "11px 14px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontSize: 10, color: C.muted, marginBottom: 3 }}>{label}</div>
              <div style={{ fontSize: 16, fontWeight: 700, color: C.text, fontFamily: "monospace" }}>{value}</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 4, padding: "3px 9px", borderRadius: 6, background: color + "22", border: `0.5px solid ${color}44` }}>
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: color, boxShadow: `0 0 5px ${color}` }} />
              <span style={{ fontSize: 10, color, fontWeight: 600 }}>{status}</span>
            </div>
          </div>
        ))}
      </div>

      {/* ── Score + Pill overview row ─────────────────────────────────────── */}
      <div style={{ display: "flex", gap: 12, marginBottom: 12, alignItems: "stretch" }}>
        {/* Score ring card */}
        <div style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 14, padding: "16px 16px 12px", display: "flex", flexDirection: "column", alignItems: "center", gap: 8, minWidth: 166 }}>
          <ScoreRing score={today.score} />
          <div style={{ fontSize: 12, fontWeight: 600, color: sColor(today.score), marginTop: -4 }}>{today.scoreLabel}</div>
          <div style={{ width: "100%", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
            {[{ l: "7日均", v: a7s, c: C.teal }, { l: "14日均", v: a30s, c: C.muted }].map(({ l, v, c }) => (
              <div key={l} style={{ textAlign: "center", padding: "6px 4px", background: C.surface, borderRadius: 7 }}>
                <div style={{ fontSize: 10, color: C.muted }}>{l}</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: c, fontFamily: "monospace" }}>{v}</div>
              </div>
            ))}
          </div>
        </div>

        {/* 2×4 pill grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gridTemplateRows: "repeat(2,1fr)", gap: 10, flex: 1 }}>
          <Pill label="睡眠总时长"  val={toHM(+today.sleepTotalTime)} color={C.teal} />
          <Pill label="深度睡眠"    val={toHM(getMin("0"))} color={C.purple} unit={`(${pct(getMin("0"), +today.sleepTotalTime)})`} />
          <Pill label="REM 眼动"    val={toHM(remMin)} color={C.blue}   unit={`(${pct(remMin, +today.sleepTotalTime)})`} />
          <Pill label="浅睡眠"      val={toHM(getMin("1"))} color="rgba(0,223,200,.6)" unit={`(${pct(getMin("1"), +today.sleepTotalTime)})`} />
          <Pill label="睡眠效率"    val={today.sleepEfficiency} unit="%" color={today.sleepEfficiency >= 85 ? C.green : C.amber} />
          <Pill label="夜醒 / 离床" val={`${getMin("2")}m / ${getMin("3")}m`} color={C.amber} />
          <Pill label="入睡潜伏"    val={getMin("5")} unit="min" color={getMin("5") > 30 ? C.amber : C.teal} />
          <Pill label="跌倒评分"    val={today.fallScore} unit="/35" color={today.fallScore > 28 ? C.red : today.fallScore > 20 ? C.amber : C.green} />
        </div>
      </div>

      {/* ── AHI gauge + Sleep timeline ────────────────────────────────────── */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
        <div style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 14, padding: "16px 20px" }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 12 }}>AHI 呼吸紊乱指数</div>
          <AhiGauge value={today.ahi} />
        </div>
        <div style={{ background: C.card, border: `0.5px solid ${C.border}`, borderRadius: 14, padding: "16px 20px" }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 12 }}>睡眠时间轴</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[
              { l: "上床时间", v: today.getBedIdx,    c: C.muted },
              { l: "就寝时间", v: today.sleepStIdx,   c: C.teal  },
              { l: "睡眠结束", v: today.sleepEdIdx,   c: C.teal  },
              { l: "离床时间", v: today.leaveBedIdx,  c: C.muted },
            ].map(({ l, v, c }) => (
              <div key={l}>
                <div style={{ fontSize: 10, color: C.muted }}>{l}</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: c, fontFamily: "monospace", letterSpacing: 1 }}>{v}</div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 10, paddingTop: 8, borderTop: `0.5px solid ${C.hint}` }}>
            <div style={{ fontSize: 10, color: C.muted, marginBottom: 5 }}>夜间离床次数 (leaveBedCount)</div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {Array.from({ length: Math.max(today.leaveBedCount, 3) }, (_, i) => (
                <div key={i} style={{ width: 22, height: 22, borderRadius: 6, background: i < today.leaveBedCount ? C.amberF : C.hint, border: `0.5px solid ${i < today.leaveBedCount ? C.amber : C.border}`, display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <span style={{ fontSize: 11, color: i < today.leaveBedCount ? C.amber : C.muted }}>↑</span>
                </div>
              ))}
              <span style={{ fontSize: 11, color: C.muted }}>{today.leaveBedCount} 次</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Tabs ─────────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
        {TABS.map(({ k, l }) => (
          <button key={k} onClick={() => setTab(k)} style={{ padding: "8px 18px", borderRadius: 9, cursor: "pointer", fontSize: 13, fontWeight: tab === k ? 600 : 400, background: tab === k ? C.tealF : "transparent", border: `0.5px solid ${tab === k ? C.teal : C.border}`, color: tab === k ? C.teal : C.muted, transition: "all .15s" }}>
            {l}
          </button>
        ))}
      </div>

      {/* ── Tab panels ───────────────────────────────────────────────────── */}
      {tab === "today" && (
        <TodayTab today={today} version={version} breathChart={breathChart} heartChart={heartChart} getMin={getMin} />
      )}
      {tab === "ai" && (
        <AITab today={today} version={version} a30s={a30s} aiText={aiText} aiLoad={aiLoad} aiDone={aiDone} runAI={runAI} />
      )}
      {tab === "history" && (
        <HistoryTab histChart={histChart} a30s={a30s} a30eff={a30eff} a30ahi={a30ahi} today={today} a7s={a7s} />
      )}
      {tab === "hecaray" && (
        <HecarayTab />
      )}
      {tab === "compare" && (
        <CompareTab today={today} version={version} />
      )}

      {/* ── Global styles ─────────────────────────────────────────────────── */}
      <style>{`
        @keyframes blink { 0%,49%{opacity:1} 50%,100%{opacity:0} }
        ::-webkit-scrollbar { width: 3px }
        ::-webkit-scrollbar-thumb { background: ${C.border}; border-radius: 4px }
        ::-webkit-scrollbar-track { background: transparent }
        input::placeholder { color: ${C.muted}; opacity: .7 }
      `}</style>
    </div>
  );
}
