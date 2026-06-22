/**
 * qinglanApi.js
 * Backend Qinglan API client — handles SHA-1 signing and server-to-server requests.
 * Secrets stay on the server; never exposed to the browser.
 *
 * Auth mechanism (from SignUtil.java):
 *   Headers: appid, timestamp, signature
 *   Body:    JSON with business parameters
 *   Sign:    SHA1(secret#timestamp#key1=value1#key2=value2#...)
 */

const crypto = require("crypto");
const fs   = require("fs");
const path = require("path");

const APP_KEY = (process.env.REACT_APP_QINGLAN_APP_KEY || process.env.QINGLAN_APP_KEY || "").trim();
const APP_SECRET = (process.env.REACT_APP_QINGLAN_APP_SECRET || process.env.QINGLAN_APP_SECRET || "").trim();
const BASE_URL = (process.env.REACT_APP_QINGLAN_API_URL || process.env.QINGLAN_API_URL || "https://qinglanst.com/prod-api/thirdparty/v2").trim().replace(/\/+$/, "");

if (!APP_KEY || !APP_SECRET) {
  console.error("[Qinglan] WARNING: APP_KEY or APP_SECRET is empty! Check .env file.");
} else {
  console.log(`[Qinglan] loaded appKey=${APP_KEY.slice(0, 8)}... baseUrl=${BASE_URL} secretLen=${APP_SECRET.length}`);
}

/* ─── Cache ─── */
const API_CACHE = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

function cacheKey(endpoint, params) {
  return endpoint + '|' + JSON.stringify(params);
}
function getCache(key) {
  const e = API_CACHE.get(key);
  if (!e) return null;
  if (Date.now() - e.ts > CACHE_TTL_MS) { API_CACHE.delete(key); return null; }
  return e.data;
}
function setCache(key, data) {
  API_CACHE.set(key, { data, ts: Date.now() });
}

/* ─── Disk Cache (persistent across restarts) ─── */
const DISK_CACHE_FILE = path.join(__dirname, "sleep_cache.json");
const DISK_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

function loadDiskCache() {
  try {
    if (fs.existsSync(DISK_CACHE_FILE)) {
      return JSON.parse(fs.readFileSync(DISK_CACHE_FILE, "utf8"));
    }
  } catch (e) {
    console.error("[DiskCache] load failed:", e.message);
  }
  return {};
}

function saveDiskCache(cache) {
  try {
    fs.writeFileSync(DISK_CACHE_FILE, JSON.stringify(cache, null, 2), "utf8");
  } catch (e) {
    console.error("[DiskCache] save failed:", e.message);
  }
}

function getDiskCache(key) {
  const cache = loadDiskCache();
  const entry = cache[key];
  if (!entry) return null;
  if (Date.now() - entry.ts > DISK_CACHE_TTL_MS) {
    delete cache[key];
    saveDiskCache(cache);
    return null;
  }
  return entry.data;
}

function setDiskCache(key, data) {
  const cache = loadDiskCache();
  cache[key] = { data, ts: Date.now() };
  saveDiskCache(cache);
}

/* ─── Helpers ─── */

function sha1(str) {
  return crypto.createHash("sha1").update(str, "utf8").digest("hex").toUpperCase();
}

function getTimestamp() {
  return Math.floor(Date.now() / 1000);
}

/**
 * Build sign string: secret#timestamp#key1=value1#key2=value2#...
 * Keys are sorted alphabetically. Values are converted with toSignValue.
 */
function buildSignStr(bodyParams, secretKey, timestamp) {
  const sortedKeys = Object.keys(bodyParams).filter(k => k !== "sign").sort();
  const pairs = sortedKeys.map(k => `${k}=${toSignValue(bodyParams[k])}#`).join("");
  return `${secretKey}#${timestamp}#${pairs}`;
}

function toSignValue(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    if (Array.isArray(value)) {
      return value.map(toSignValue).join("=");
    }
    // Map / object: sort keys and join with =
    const sortedKeys = Object.keys(value).sort();
    return sortedKeys
      .filter(k => value[k] !== null && value[k] !== undefined)
      .map(k => `${k}=${toSignValue(value[k])}`)
      .join("=");
  }
  return String(value);
}

function buildSignedHeaders(bodyParams) {
  const timestamp = getTimestamp();
  const signStr = buildSignStr(bodyParams, APP_SECRET, timestamp);
  const signature = sha1(signStr);
  console.log(`[QinglanSign] timestamp=${timestamp} signStr=${JSON.stringify(signStr)} signature=${signature}`);
  return {
    appid: APP_KEY,
    timestamp: String(timestamp),
    signature,
  };
}

async function requestPost(endpoint, bodyParams = {}) {
  const key = cacheKey(endpoint, bodyParams);
  const cached = getCache(key);
  if (cached) return cached;

  const url = `${BASE_URL}${endpoint}`;
  const headers = buildSignedHeaders(bodyParams);

  const options = {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(bodyParams),
  };

  const response = await fetch(url, options);
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`); }
  if (data.code !== 0 && data.code !== 200) {
    throw new Error(`[Qinglan ${endpoint}] code=${data.code} msg=${data.msg || 'unknown'}`);
  }
  const result = data.data || data;
  setCache(key, result);
  return result;
}

async function requestGet(endpoint, queryParams = {}) {
  const key = cacheKey(endpoint, queryParams);
  const cached = getCache(key);
  if (cached) return cached;

  const qs = new URLSearchParams(queryParams).toString();
  const url = `${BASE_URL}${endpoint}${qs ? "?" + qs : ""}`;
  const headers = buildSignedHeaders(queryParams);

  const response = await fetch(url, {
    method: "GET",
    headers,
  });
  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch { throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`); }
  if (data.code !== 0 && data.code !== 200) {
    throw new Error(`[Qinglan ${endpoint}] code=${data.code} msg=${data.msg || 'unknown'}`);
  }
  const result = data.data || data;
  setCache(key, result);
  return result;
}

/* ─── Normalization ─── */

function normalizeSleepReport(raw) {
  if (!raw || typeof raw !== 'object') return raw;
  const r = { ...raw };

  // date: "2026-05-06T00:00:00.000+08:00" → "2026-05-06"
  if (r.date && r.date.includes('T')) {
    r.date = r.date.slice(0, 10);
  }

  // Parse waveform dataList strings → numbers
  if (r.breathRateVo?.dataList) {
    r.breathRateVo = {
      ...r.breathRateVo,
      dataList: r.breathRateVo.dataList.map(v => parseFloat(v) || 0),
    };
  }
  if (r.heartRateVo?.dataList) {
    r.heartRateVo = {
      ...r.heartRateVo,
      dataList: r.heartRateVo.dataList.map(v => parseFloat(v) || 0),
    };
  }

  // alarmEvents.ts: "2026-05-05 21:22:25" → "21:22"
  if (Array.isArray(r.alarmEvents)) {
    r.alarmEvents = r.alarmEvents.map(ev => ({
      ...ev,
      ts: ev.ts && ev.ts.length > 5 ? ev.ts.slice(11, 16) : ev.ts,
    }));
  }

  // Index timestamps: strip seconds and Chinese suffixes
  const toHHMM = t => {
    if (!t || typeof t !== 'string') return t;
    const m = t.match(/(\d{2}):(\d{2})/);
    if (!m) return t;
    return `${m[1]}:${m[2]}`;
  };
  if (r.getBedIdx)   r.getBedIdx   = toHHMM(r.getBedIdx);
  if (r.sleepStIdx)  r.sleepStIdx  = toHHMM(r.sleepStIdx);
  if (r.sleepEdIdx)  r.sleepEdIdx  = toHHMM(r.sleepEdIdx);
  if (r.leaveBedIdx) r.leaveBedIdx = toHHMM(r.leaveBedIdx);

  // statisticalData startTime/endTime: "2026-05-07 00:08:27" → "00:08"
  if (Array.isArray(r.statisticalData)) {
    r.statisticalData = r.statisticalData.map(seg => ({
      ...seg,
      startTime: seg.startTime && seg.startTime.length > 5 ? seg.startTime.slice(11, 16) : seg.startTime,
      endTime:   seg.endTime   && seg.endTime.length   > 5 ? seg.endTime.slice(11, 16)   : seg.endTime,
    }));
  }

  return r;
}

/* ─── API methods ─── */

function getSleepReport({ uids, date, version }) {
  const uid = Array.isArray(uids) ? uids[0] : uids;
  const diskKey = `report:${uid}:${date}:${version || "default"}`;
  const cached = getDiskCache(diskKey);
  if (cached) {
    console.log(`[DiskCache] hit ${diskKey}`);
    return Promise.resolve(cached);
  }

  const body = { uids, date };
  if (version) body.version = version;
  return requestPost("/report", body).then(arr => {
    const raw = Array.isArray(arr) ? arr[0] : arr;
    const normalized = normalizeSleepReport(raw);
    setDiskCache(diskKey, normalized);
    return normalized;
  });
}

function getWxToken({ uid }) {
  return requestGet("/api/v2/user/getWxToken", { uid });
}

function getSleepHistory({ uid, startDate, endDate }) {
  return requestGet("/api/v2/sleep/getSleepHistory", { uid, startDate, endDate });
}

function getUserActivity({ uid, date }) {
  return requestGet("/api/v2/user/getActivity", { uid, date });
}

function getRiskRanking({ page = 1, pageSize = 20 }) {
  return requestPost("/api/v2/sleep/getRiskRanking", { page, pageSize });
}

function getDeviceInfo({ deviceType } = {}) {
  const params = deviceType ? { deviceType } : {};
  return requestGet("/getDeviceInfo", params);
}

function queryPupillusInfo({ uid }) {
  return requestGet("/api/v2/device/queryPupillusInfo", { uid });
}

function getRealTimeStatus({ uid }) {
  return requestGet("/api/v2/device/getRealTimeStatus", { uid });
}

function setAlarmThreshold(body) {
  return requestPost("/api/v2/alarm/setAlarmThreshold", body);
}

function getAlarmThreshold({ uid }) {
  return requestGet("/api/v2/alarm/getAlarmThreshold", { uid });
}

function getAlarmHistory({ uid, startTime, endTime, page = 1, pageSize = 20 }) {
  return requestGet("/api/v2/alarm/getAlarmHistory", { uid, startTime, endTime, page, pageSize });
}

/* ─── Webhook stubs ─── */

function verifyWebhook(req, res, next) {
  // TODO: implement Qinglan webhook signature verification if needed.
  // For now, pass through so the endpoint is functional.
  next();
}

async function handleWebhookEvent(body) {
  console.log("[Webhook] received event:", JSON.stringify(body));
}

/* ─── Exports ─── */

module.exports = {
  getSleepReport,
  getWxToken,
  getSleepHistory,
  getUserActivity,
  getRiskRanking,
  getDeviceInfo,
  queryPupillusInfo,
  getRealTimeStatus,
  setAlarmThreshold,
  getAlarmThreshold,
  getAlarmHistory,
  verifyWebhook,
  handleWebhookEvent,
};
