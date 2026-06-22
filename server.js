/**
 * server.js
 * Express 后端 — 清澜 API 代理服务
 *
 * 职责:
 *  1. 持有 secret，对所有清澜请求签名（secret 绝不暴露给浏览器）
 *  2. 提供 /api/sleep/* 路由给 React 前端调用
 *  3. /api/sleep/history 批量拉取最近 14 天报告（Qinglan 默认保存 14 天）
 *
 * 限流说明:
 *  - /report 接口 10s 内最大 20 次
 *  - 14 天并发 < 20，无需额外延时
 *
 * 启动:
 *  npm install express cors node-fetch
 *  node server.js
 */

require('dotenv').config();

const crypto  = require('crypto');
const express = require('express');
const cors    = require('cors');
const { getSleepReport, getWxToken, getDeviceInfo } = require('./qinglanApi');

const app  = express();
const PORT = process.env.PORT || 4000;

// ── AntAngel (安诊儿) Medical LLM configuration ────────────────────────────
const ANTANGEL_API_KEY  = process.env.ANTANGEL_API_KEY  || "";
const ANTANGEL_BASE_URL = process.env.ANTANGEL_BASE_URL || "https://api.tbox.cn/api/llm/v1/";
const ANTANGEL_MODEL    = process.env.ANTANGEL_MODEL    || "Ling-1T";

// ─────────────────────────────────────────────────────────────────────────────
// Middleware
// ─────────────────────────────────────────────────────────────────────────────
app.use(cors({ origin: ['http://localhost:3000', 'http://localhost:3001', 'http://localhost:5173'] }));
app.use(express.json());

// ─────────────────────────────────────────────────────────────────────────────
// Helper
// ─────────────────────────────────────────────────────────────────────────────
const ok  = (res, data)    => res.json({ code: 200, data });
const err = (res, e, code = 500) => {
  console.error(e?.message || e);
  res.status(code).json({ code, msg: e?.message || String(e) });
};

// ─────────────────────────────────────────────────────────────────────────────
// Sleep
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/sleep/report?uid=xxx&date=2026-04-29
 * 单日睡眠报告 (getSleepReport)
 */
app.get('/api/sleep/report', async (req, res) => {
  const { uid, date, version } = req.query;
  if (!uid || !date) return err(res, new Error('uid 和 date 必填'), 400);
  try { ok(res, await getSleepReport({ uids: [uid], date, version })); }
  catch (e) { err(res, e); }
});

// ─────────────────────────────────────────────────────────────────────────────
// Device list + dashboard summary
// ─────────────────────────────────────────────────────────────────────────────

/**
 * GET /api/device/list
 * Returns all bound devices (radar + emergency).
 */
app.get('/api/device/list', async (req, res) => {
  try {
    const devices = await getDeviceInfo();
    ok(res, devices);
  } catch (e) { err(res, e); }
});

/**
 * GET /api/dashboard/summary
 * For each known device, fetch today's sleep report in parallel.
 * Returns array of { uid, report } objects (null report if no data today).
 * Respects Qinglan rate limit: ≤20 calls / 10s.
 */
app.get('/api/dashboard/summary', async (req, res) => {
  try {
    // 1. Get all devices
    const devices = await getDeviceInfo();
    const uidList = Array.isArray(devices)
      ? devices.map(d => d.uid || d.deviceId || d.id).filter(Boolean)
      : [];

    if (uidList.length === 0) {
      return ok(res, []);
    }

    // 2. Today's date
    const today = new Date();
    const dateStr = today.toISOString().slice(0, 10);

    // 3. Fetch today's report for each device (parallel, within rate limit for ≤20 devices)
    const results = await Promise.allSettled(
      uidList.map(uid => getSleepReport({ uids: [uid], date: dateStr }))
    );

    const summary = uidList.map((uid, i) => {
      const r = results[i];
      const device = devices[i] || {};
      if (r.status === 'rejected' || !r.value) {
        return { uid, name: device.name || device.alias || uid, report: null };
      }
      return { uid, name: device.name || device.alias || uid, report: r.value };
    });

    ok(res, summary);
  } catch (e) { err(res, e); }
});

/**
 * GET /api/sleep/token?uid=xxx
 * 获取 H5 URL Token (getWxToken)
 */
app.get('/api/sleep/token', async (req, res) => {
  const { uid } = req.query;
  if (!uid) return err(res, new Error('uid 必填'), 400);
  try { ok(res, await getWxToken({ uid })); }
  catch (e) { err(res, e); }
});

/**
 * GET /api/sleep/history?uid=xxx&days=14
 *
 * 并发拉取最近 N 天的睡眠摘要，供趋势图使用。
 * Qinglan 默认保存 14 天报告；接口限流 10s 内最大 20 次。
 * 14 天并发 < 20 次，无需额外延时。
 *
 * 返回 Array<HistoryDay> 按日期升序排列。
 */
app.get('/api/sleep/history', async (req, res) => {
  const { uid, days = 14, endDate } = req.query;
  if (!uid) return err(res, new Error('uid 必填'), 400);

  const n    = Math.min(Math.max(parseInt(days) || 14, 1), 14);
  const anchor = endDate ? new Date(endDate) : new Date();
  const dates = Array.from({ length: n }, (_, i) => {
    const d = new Date(anchor);
    d.setDate(d.getDate() - (n - 1 - i));   // 从最旧到最新
    return d.toISOString().slice(0, 10);
  });

  // 并发拉取（14 < 20，符合 10s 限流）
  const results = await Promise.allSettled(
    dates.map(date => getSleepReport({ uids: [uid], date }))
  );

  const history = results.map((r, i) => {
    const date  = dates[i];
    const label = `${parseInt(date.slice(5, 7))}/${parseInt(date.slice(8, 10))}`;
    if (r.status === 'rejected') return null;   // 当日无数据

    const d = r.value;
    const sl = d.sleepIndexCommonList ?? [];
    const get = st => parseInt(sl.find(x => x.status === st)?.value || '0');

    return {
      date,
      label,
      score:          d.score,
      total:          parseInt(d.sleepTotalTime || 0),
      deep:           get('0'),
      rem:            get('7'),
      light:          get('1'),
      ahi:            parseFloat(d.ahi || 0),
      breath:         d.breathRateVo?.avg   ?? 0,
      heart:          d.heartRateVo?.avg    ?? 0,
      events:         (d.alarmEvents ?? []).length,
      sleepEfficiency:parseFloat(d.sleepEfficiency || 0),
    };
  }).filter(Boolean);  // 过滤掉无数据的日期

  ok(res, history);
});

// ─────────────────────────────────────────────────────────────────────────────
// Hecaray Health Report API (proxy with server-side signing)
// ─────────────────────────────────────────────────────────────────────────────

const HECARAY_BASE_URL    = (process.env.HECARAY_BASE_URL    || "http://59.110.175.77:4859").replace(/\/+$/, "");
const HECARAY_CONTROL_URL = (process.env.HECARAY_CONTROL_URL || "http://59.110.175.77:4861").replace(/\/+$/, "");
const HECARAY_APPKEY      = process.env.HECARAY_APPKEY       || "";
const HECARAY_SECRET      = process.env.HECARAY_SECRET       || "";
const HECARAY_DEFAULT_DB  = process.env.HECARAY_DEFAULT_DB   || "x2_prod";
const HECARAY_DEVICE_PARAM= process.env.HECARAY_DEVICE_PARAM || "device_name";

function hecaraySign(params, secret) {
  const sorted = Object.keys(params)
    .filter(k => k !== "sign" && params[k] !== undefined && params[k] !== null && params[k] !== "")
    .sort()
    .map(k => `${k}=${params[k]}`);
  sorted.push(`secret=${secret}`);
  return crypto.createHash("md5").update(sorted.join("&"), "utf8").digest("hex").toUpperCase();
}

function hecarayParams(input) {
  const timestamp = String(Date.now());
  const params = { ...input, appkey: HECARAY_APPKEY, timestamp };
  params.sign = hecaraySign(params, HECARAY_SECRET);
  return new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "")
      .map(([k, v]) => [k, String(v)])
  ).toString();
}

async function hecarayFetch(path, queryObj) {
  if (!HECARAY_APPKEY)  throw new Error("HECARAY_APPKEY not configured");
  if (!HECARAY_SECRET)  throw new Error("HECARAY_SECRET not configured");
  const qs  = hecarayParams(queryObj);
  const url = `${HECARAY_BASE_URL}${path}?${qs}`;
  const res = await fetch(url, { headers: { accept: "application/json" } });
  const text = await res.text();
  let parsed;
  try { parsed = text ? JSON.parse(text) : {}; }
  catch { return { code: res.status, msg: "Non-JSON response", data: text }; }
  // Check for API-level error codes first (e.g. code:404 "No record matched")
  if (parsed.code !== undefined && parsed.code !== 200 && parsed.code !== 0) {
    throw new Error(parsed.msg || `Hecaray API error code ${parsed.code}`);
  }
  // Unwrap: Hecaray API wraps as { code, data, msg }; extract .data if present
  if (parsed.data !== undefined && parsed.data !== null) {
    const inner = parsed.data;
    // Guard: if .data is a non-object sentinel (e.g. -1), treat as empty
    if (typeof inner === "number" || typeof inner === "boolean") {
      return {};
    }
    // The API may return .data as a JSON-encoded string; parse it
    if (typeof inner === "string") {
      try { return JSON.parse(inner); }
      catch { return inner; }
    }
    return inner;
  }
  return parsed;
}

function normDate(v) {
  if (!v) return undefined;
  const t = String(v).trim();
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(t)) {
    const [y, m, d] = t.split("-");
    return `${y}-${m.padStart(2,"0")}-${d.padStart(2,"0")}`;
  }
  return t;
}

/**
 * GET /api/hecaray/dailyreport?deviceId=...&date=...&db=...
 */
app.get('/api/hecaray/dailyreport', async (req, res) => {
  const { deviceId, date, db } = req.query;
  if (!deviceId || !date) return err(res, new Error("deviceId and date required"), 400);
  try {
    const data = await hecarayFetch("/dailyreport", {
      [HECARAY_DEVICE_PARAM]: deviceId,
      db: db || HECARAY_DEFAULT_DB,
      date: normDate(date),
    });
    ok(res, data);
  } catch (e) { err(res, e); }
});

/**
 * GET /api/hecaray/periodreport?deviceId=...&startDate=...&endDate=...&db=...
 */
app.get('/api/hecaray/periodreport', async (req, res) => {
  const { deviceId, startDate, endDate, db } = req.query;
  if (!deviceId || !startDate || !endDate) return err(res, new Error("deviceId, startDate, endDate required"), 400);
  try {
    const data = await hecarayFetch("/periodreport", {
      [HECARAY_DEVICE_PARAM]: deviceId,
      db: db || HECARAY_DEFAULT_DB,
      start_date: normDate(startDate),
      end_date:   normDate(endDate),
    });
    ok(res, data);
  } catch (e) { err(res, e); }
});

/**
 * GET /api/hecaray/reportindex?deviceId=...&startDate=...&endDate=...&db=...
 */
app.get('/api/hecaray/reportindex', async (req, res) => {
  const { deviceId, startDate, endDate, db } = req.query;
  if (!deviceId || !startDate || !endDate) return err(res, new Error("deviceId, startDate, endDate required"), 400);
  try {
    const data = await hecarayFetch("/reportindex", {
      [HECARAY_DEVICE_PARAM]: deviceId,
      db: db || HECARAY_DEFAULT_DB,
      start_date: normDate(startDate),
      end_date:   normDate(endDate),
    });
    ok(res, data);
  } catch (e) { err(res, e); }
});

/**
 * GET /api/hecaray/fullreport?deviceId=...&date=...&target=...&db=...
 */
app.get('/api/hecaray/fullreport', async (req, res) => {
  const { deviceId, date, target, db } = req.query;
  if (!deviceId || !date || !target) return err(res, new Error("deviceId, date, target required"), 400);
  try {
    const data = await hecarayFetch("/fullreport", {
      [HECARAY_DEVICE_PARAM]: deviceId,
      db: db || HECARAY_DEFAULT_DB,
      date: normDate(date),
      target,
    });
    ok(res, data);
  } catch (e) { err(res, e); }
});

/**
 * POST /api/hecaray/control
 * Body: { device_name, ...other control params }
 * Signs body fields with secret and POSTs to control endpoint.
 */
app.post('/api/hecaray/control', async (req, res) => {
  if (!HECARAY_APPKEY) return err(res, new Error("HECARAY_APPKEY not configured"), 500);
  if (!HECARAY_SECRET) return err(res, new Error("HECARAY_SECRET not configured"), 500);

  const timestamp = String(Date.now());
  const body = {
    ...req.body,
    appkey: HECARAY_APPKEY,
    timestamp,
    db: req.body.db || HECARAY_DEFAULT_DB,
  };
  body.sign = hecaraySign(body, HECARAY_SECRET);

  try {
    const url = `${HECARAY_CONTROL_URL}/control`;
    const apiRes = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    });
    const text = await apiRes.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; }
    catch { data = { code: apiRes.status, msg: "Non-JSON response", data: text }; }
    ok(res, data);
  } catch (e) { err(res, e); }
});

// ─────────────────────────────────────────────────────────────────────────────
// AntAngel AI — Sleep Analysis
// ─────────────────────────────────────────────────────────────────────────────

const EVENT_LABEL = {
  11: "呼吸过快", 12: "呼吸过缓", 13: "呼吸暂停",
  14: "心率过高", 15: "心率过低", 16: "生命体征弱",
};

function toHM(m) {
  const h = Math.floor(m / 60), mm = m % 60;
  return `${h}h ${mm < 10 ? "0" : ""}${mm}m`;
}

function pct(p, t) {
  return t ? `${((p / t) * 100).toFixed(0)}%` : "0%";
}

function avgArr(a) {
  return a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0;
}

function ahiSev(v) {
  return v <= 5 ? "正常" : v <= 15 ? "轻度" : "重度";
}

/**
 * Build the sleep analysis prompt.
 * Runs on the server so the prompt stays private.
 */
function buildAnalyzePrompt(d, hist = []) {
  const sl = d.sleepIndexCommonList || [];
  const get = st => sl.find(x => String(x.status) === st)?.value || "0";
  const remVal = get("7") !== "0" ? get("7") : String(d.eyeMovementVo?.totalDuration || "0");

  const last7  = hist.slice(-7);
  const a7s    = Math.round(avgArr(last7.map(x => x.score)));
  const a30s   = Math.round(avgArr(hist.map(x => x.score)));
  const a30ahi = avgArr(hist.map(x => x.ahi)).toFixed(1);
  const a30eff = avgArr(hist.map(x => x.sleepEfficiency)).toFixed(1);

  const eyeSection = d.version === "2.1" && d.eyeMovementVo
    ? `\n眼动（REM）详情（v2.1）: ${d.eyeMovementVo.cycleCount}个周期 | 总时长${d.eyeMovementVo.totalDuration}分钟 | 均时${d.eyeMovementVo.avgDuration}分钟/周期 | 首次眼动${d.eyeMovementVo.firstCycleTime} | 平均强度${(d.eyeMovementVo.avgIntensity * 100).toFixed(0)}%\n眼动周期: ${(d.eyeMovementCycles || []).map(c => `第${c.cycleIndex}周期 ${c.startTime}–${c.endTime}（${c.durationMin}min，强度${(c.intensity * 100).toFixed(0)}%）`).join("; ")}`
    : "";

  return `你是专业睡眠医学分析师，请对下列毫米波雷达传感器（清澜设备 ${d.uid}）采集的完整睡眠报告进行深度分析。中文输出，每项2-4个要点，"## 标题"格式，"- "条目，重要数字**加粗**。

【今日睡眠报告 ${d.date}，API版本 v${d.version}】
综合评分: ${d.score}/100（${d.scoreLabel}）| 跌倒评分: ${d.fallScore}/35
睡眠效率: ${d.sleepEfficiency}% | 睡眠质量指数: ${d.sleepQuality}
上床: ${d.getBedIdx} → 入睡: ${d.sleepStIdx} | 入睡潜伏: ${get("5")}分钟
睡眠结束: ${d.sleepEdIdx} → 离床: ${d.leaveBedIdx} | 夜间离床次数: ${d.leaveBedCount}次
睡眠总时长: ${d.sleepTotalTime}分钟（${toHM(+d.sleepTotalTime)}）| 在床时长: ${d.onBedTime}分钟

睡眠分期: 深睡 ${get("0")}min（${pct(+get("0"), +d.sleepTotalTime)}）| 浅睡 ${get("1")}min（${pct(+get("1"), +d.sleepTotalTime)}）| REM眼动 ${remVal}min（${pct(+remVal, +d.sleepTotalTime)}）| 夜醒 ${get("2")}min | 离床 ${get("3")}min | 入睡耗时 ${get("5")}min
${eyeSection}
AHI: ${d.ahi}次/小时（${ahiSev(parseFloat(d.ahi))}，0-5正常/5-15轻度/15+重度）
呼吸: 最低${d.breathRateVo?.min} / 均值${d.breathRateVo?.avg} / 最高${d.breathRateVo?.max}次/分（${d.breathRateVo?.avgLabel}）
心率: 最低${d.heartRateVo?.min} / 均值${d.heartRateVo?.avg} / 最高${d.heartRateVo?.max}次/分（${d.heartRateVo?.avgLabel}）

告警事件(${(d.alarmEvents || []).length}次): ${(d.alarmEvents || []).map(e => `${e.ts} ${EVENT_LABEL[e.eventType] || e.eventName || e.eventType}`).join("; ") || "无"}

系统评估: 深睡占比-${d.evaluation?.sleepDeepRatioEvaluation}; 夜间离床-${d.evaluation?.sleepLeaveBedEvaluation}; 就寝时间-${d.evaluation?.sleepStartTimeEvaluation}; 睡眠时长-${d.evaluation?.sleepDurationEvaluation}; AHI-${d.evaluation?.sleepAHIEvaluation}
系统总结: ${d.evaluation?.sleepAnalysisEvaluation}

日间活动: 步数${d.userActivity?.stepNumber}步 | 行走${d.userActivity?.walkDuration}（${d.userActivity?.walkDurationRatio}）| 静态${d.userActivity?.staticDuration}（${d.userActivity?.staticDurationRatio}）| 速度${d.userActivity?.speed}m/min | 进出${d.userActivity?.entryRoomCount}次

【14天历史】14日均评分${a30s} | 7日均评分${a7s}（今日${d.score >= a7s ? "高" : "低"}均值${Math.abs(d.score - a7s)}分）| 14日均AHI${a30ahi} | 14日均睡眠效率${a30eff}%

请输出：
## 整体睡眠质量评估
## 睡眠结构深度分析（深睡/REM眼动周期/浅睡/夜醒健康度）
## AHI与呼吸健康评估
## 告警事件解读
## 日间活动对睡眠质量的影响
## 14天趋势与纵向对比
## 优先级排序的改善建议`;
}

/**
 * POST /api/sleep/analyze
 * Streaming sleep analysis via AntAngel (安诊儿) medical LLM.
 * Request body: { today, history }
 * Response: SSE stream (OpenAI chat-completions delta format)
 */
app.post('/api/sleep/analyze', async (req, res) => {
  const { today, history } = req.body;
  if (!today) return err(res, new Error('today data required'), 400);
  if (!ANTANGEL_API_KEY) return err(res, new Error('ANTANGEL_API_KEY not configured'), 500);

  const systemPrompt =
    "你是专业睡眠医学分析师，专注健康管理，语气温暖亲切、通俗易懂。" +
    "禁止做出诊断、开具处方，任何紧急情况均引导联系医生或急救。";

  let userPrompt;
  try {
    userPrompt = buildAnalyzePrompt(today, history || []);
  } catch (buildErr) {
    console.error('[AntAngel] prompt build error:', buildErr);
    return err(res, new Error(`Prompt build failed: ${buildErr.message}`), 500);
  }

  const url = `${ANTANGEL_BASE_URL.replace(/\/+$/, "")}/chat/completions`;
  console.log(`[AntAngel] → ${url}  model=${ANTANGEL_MODEL}  prompt=${userPrompt.length} chars`);

  const ctrl = new AbortController();
  const timeout = setTimeout(() => ctrl.abort(), 60_000);   // 60 s timeout

  try {
    const apiRes = await fetch(url, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${ANTANGEL_API_KEY}`,
      },
      body: JSON.stringify({
        model: ANTANGEL_MODEL,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user",   content: userPrompt  },
        ],
        temperature: 0.3,
        max_tokens:  2048,
        stream: true,
      }),
    });
    clearTimeout(timeout);

    console.log(`[AntAngel] ← HTTP ${apiRes.status}  content-type=${apiRes.headers.get('content-type') || '?'}`);

    if (!apiRes.ok) {
      const text = await apiRes.text();
      console.error(`[AntAngel] API error body: ${text.slice(0, 500)}`);
      throw new Error(`AntAngel API ${apiRes.status}: ${text.slice(0, 300)}`);
    }

    // Forward the SSE stream verbatim to the browser
    res.setHeader('Content-Type',  'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection',    'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');  // nginx compat

    const reader  = apiRes.body.getReader();
    const decoder = new TextDecoder();
    let chunkCount = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      res.write(chunk);
      if (typeof res.flush === 'function') res.flush();
      if (++chunkCount <= 3) console.log(`[AntAngel] chunk #${chunkCount} forwarded (${chunk.length} chars)`);
    }
    const tail = decoder.decode(); // flush remaining bytes
    if (tail) res.write(tail);

    res.write('data: [DONE]\n\n');
    res.end();
  } catch (e) {
    clearTimeout(timeout);
    console.error('[AntAngel] analyze error:', e.message);
    if (!res.headersSent) {
      err(res, e);
    } else {
      // Headers already sent (stream started); inject error as SSE event
      res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
    }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Start
// ─────────────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n[清澜代理] 服务已启动 http://localhost:${PORT}`);
  console.log(`  GET  /api/device/list`);
  console.log(`  GET  /api/dashboard/summary`);
  console.log(`  GET  /api/sleep/report?uid=UID&date=YYYY-MM-DD`);
  console.log(`  GET  /api/sleep/history?uid=UID&days=14`);
  console.log(`  GET  /api/sleep/token?uid=UID`);
  console.log(`  POST /api/sleep/analyze  (AntAngel 安诊儿)`);
  console.log(`  GET  /api/hecaray/dailyreport?deviceId=...&date=...`);
  console.log(`  GET  /api/hecaray/fullreport?deviceId=...&date=...&target=...`);
  console.log(`  POST /api/hecaray/control  (Hecaray 控制指令)\n`);
});

module.exports = app;
