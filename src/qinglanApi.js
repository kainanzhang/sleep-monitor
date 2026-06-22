/**
 * Qinglan API Client
 * All requests go through the local backend proxy to avoid CORS.
 * Signing is handled server-side; no secrets in the browser.
 *
 * Mock fallback: if the backend is unreachable or returns an error,
 * all public functions gracefully return deterministic mock data.
 */

import { genToday, genHistory, MOCK_USERS } from "./mockData";

const APP_KEY = process.env.REACT_APP_QINGLAN_APP_KEY || "";
const USE_MOCK = !APP_KEY;  // auto-enable mock when no key is configured

/**
 * Generic HTTP request wrapper (proxied via server.js)
 */
async function request(endpoint, params = {}, method = "GET") {
  const url = method === "GET"
    ? `${endpoint}?${new URLSearchParams(params).toString()}`
    : endpoint;

  const options = {
    method,
    headers: {
      "Content-Type": "application/json",
    },
  };

  if (method !== "GET") {
    options.body = JSON.stringify(params);
  }

  try {
    const response = await fetch(url, options);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
    const data = await response.json();
    if (data.code !== 0 && data.code !== 200) {
      throw new Error(data.msg || `API Error: ${data.code}`);
    }
    return data.data || data;
  } catch (error) {
    console.error(`[qinglanapi] ${endpoint} failed:`, error);
    throw error;
  }
}

// ── Mock helpers ─────────────────────────────────────────────────────────────

/** Build a mock dashboard summary from MOCK_USERS + genToday(). */
function mockDashboardSummary() {
  return MOCK_USERS.map(u => ({
    uid: u.uid,
    name: u.name,
    report: { ...genToday("2.1"), uid: u.uid, score: u.score, scoreLabel: u.label,
              ahi: String(u.ahi), sleepTotalTime: String(Math.round(u.sleepH * 60)),
              heartRateVo: { avg: u.hr }, breathRateVo: { avg: u.breath },
              sleepIndexCommonList: [
                { name: "深睡时长", value: String(Math.round(u.sleepH * 60 * u.deepPct / 100)), status: "0" },
                { name: "浅睡时长", value: String(Math.round(u.sleepH * 60 * 0.55)),           status: "1" },
                { name: "夜醒时长", value: "0",                                                status: "2" },
                { name: "夜里离床时长", value: "0",                                            status: "3" },
                { name: "入睡时长", value: "15",                                                status: "5" },
                { name: "眼动时长", value: String(Math.round(u.sleepH * 60 * 0.20)),           status: "7" },
              ],
              alarmEvents: Array.from({ length: u.events }, (_, i) => ({
                ts: "00:00", eventName: "mock", eventType: 13,
              })),
            },
  }));
}

/** Build a mock sleep report for a given uid/date/version. */
function mockSleepReport(uid, date, version = "2.1") {
  const today = genToday(version);
  // Look up user-specific metrics from MOCK_USERS for variation
  const mu = MOCK_USERS.find(u => u.uid === uid);
  if (mu) {
    today.score = mu.score;
    today.scoreLabel = mu.label;
    today.uid = uid;
    today.ahi = String(mu.ahi);
    today.sleepTotalTime = String(Math.round(mu.sleepH * 60));
    today.heartRateVo = { ...today.heartRateVo, avg: mu.hr };
    today.breathRateVo = { ...today.breathRateVo, avg: mu.breath };
  }
  if (date) today.date = date;
  return today;
}

/** Build mock 14-day history. */
function mockSleepHistory() {
  return genHistory();
}

/**
 * Get dashboard summary: device list + today's report for each device
 * Falls back to MOCK_USERS + genToday() when API is unavailable.
 * @returns {Promise<Array<{uid: string, name: string, report: Object|null}>>}
 */
export async function getDashboardSummary() {
  if (USE_MOCK) {
    console.log("[qinglanapi] mock: getDashboardSummary");
    return mockDashboardSummary();
  }
  try {
    return await request("/api/dashboard/summary", {}, "GET");
  } catch (e) {
    console.warn("[qinglanapi] API failed, using mock dashboard:", e.message);
    return mockDashboardSummary();
  }
}

/**
 * Get device list from Qinglan
 * @param {string} [deviceType] - 1=radar, 2=emergency
 * @returns {Promise<Array>} Device list
 */
export async function getDeviceList(deviceType) {
  const params = deviceType ? { deviceType } : {};
  return request("/api/device/list", params, "GET");
}

/**
 * Get sleep report data for a specific user and date
 * Falls back to genToday() when API is unavailable.
 * @param {string} uid - Device/user ID
 * @param {string} date - Date in YYYY-MM-DD format
 * @param {string} [version] - API version "2.0" | "2.1"
 * @returns {Promise<Object>} Sleep report data
 */
export async function getSleepReport(uid, date, version) {
  if (USE_MOCK) {
    console.log(`[qinglanapi] mock: getSleepReport uid=${uid} date=${date}`);
    return mockSleepReport(uid, date, version);
  }
  try {
    const params = { uid, date };
    if (version) params.version = version;
    return await request("/api/sleep/report", params, "GET");
  } catch (e) {
    console.warn(`[qinglanapi] API failed, using mock report for ${uid}:`, e.message);
    return mockSleepReport(uid, date, version);
  }
}

/**
 * Get sleep report data by GET request (legacy alias)
 */
export async function getSleepReportGET(uid, date, version) {
  return getSleepReport(uid, date, version);
}

/**
 * Get WeChat token for official report iframe URL
 * @param {string} uid - Device/user ID
 * @returns {Promise<string>} URL token
 */
export async function getWxToken(uid) {
  const data = await request("/api/sleep/token", { uid }, "GET");
  return data.token || data.urlToken || data.wxToken || data;
}

/**
 * Get historical sleep data for trend charts (proxied via backend)
 * Falls back to genHistory() when API is unavailable.
 * @param {string} uid - Device/user ID
 * @param {string} startDate - Start date YYYY-MM-DD (used as endDate anchor)
 * @param {string} endDate - End date YYYY-MM-DD (optional)
 * @returns {Promise<Array>} Array of daily summaries
 */
export async function getSleepHistory(uid, startDate, endDate) {
  if (USE_MOCK) {
    console.log(`[qinglanapi] mock: getSleepHistory uid=${uid}`);
    return mockSleepHistory();
  }
  try {
    const end = endDate || startDate;
    return await request("/api/sleep/history", { uid, days: 14, endDate: end }, "GET");
  } catch (e) {
    console.warn(`[qinglanapi] API failed, using mock history for ${uid}:`, e.message);
    return mockSleepHistory();
  }
}

/**
 * Get device/user activity data (daytime activity)
 * Not yet exposed by backend proxy.
 * @param {string} uid - Device/user ID
 * @param {string} date - Date YYYY-MM-DD
 * @returns {Promise<Object>} User activity data
 */
export async function getUserActivity(uid, date) {
  console.warn("[qinglanapi] getUserActivity not implemented in proxy");
  return null;
}

/**
 * Batch fetch multiple reports (for 30-day history)
 */
export async function batchGetSleepReports(uid, dates) {
  const results = await Promise.allSettled(
    dates.map((date) =>
      getSleepReport(uid, date).catch((err) => {
        console.warn(`[qinglanapi] Failed to fetch ${date}:`, err.message);
        return null;
      })
    )
  );
  return results
    .filter((r) => r.status === "fulfilled" && r.value)
    .map((r) => r.value);
}

/**
 * Build official report iframe URL with token
 * @param {string} uid
 * @param {string} date
 * @param {string} token
 * @param {string} lang
 * @returns {string}
 */
export function buildReportUrl(uid, date, token, lang = "zh_CN") {
  const params = new URLSearchParams({ uid, date, url_token: token, lang });
  return `https://qinglanst.com/h5/#/pgkSub/sleep-report/index?${params.toString()}`;
}

/**
 * Check API configuration status
 * @returns {{configured: boolean, appKey: string, baseUrl: string}}
 */
export function getApiStatus() {
  return {
    configured: !!APP_KEY,
    appKey: APP_KEY ? `${APP_KEY.slice(0, 4)}****` : "",
    baseUrl: "/api",
  };
}

export const BASE_URL = "/api";
