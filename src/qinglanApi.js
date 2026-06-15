/**
 * Qinglan API Client
 * All requests go through the local backend proxy to avoid CORS.
 * Signing is handled server-side; no secrets in the browser.
 */

const APP_KEY = process.env.REACT_APP_QINGLAN_APP_KEY || "";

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
 * @param {string} uid - Device/user ID
 * @param {string} date - Date in YYYY-MM-DD format
 * @param {string} [version] - API version "2.0" | "2.1"
 * @returns {Promise<Object>} Sleep report data
 */
export async function getSleepReport(uid, date, version) {
  const params = { uid, date };
  if (version) params.version = version;
  return request("/api/sleep/report", params, "GET");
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
 * Backend returns pre-formatted chart data.
 * @param {string} uid - Device/user ID
 * @param {string} startDate - Start date YYYY-MM-DD (used as endDate anchor)
 * @param {string} endDate - End date YYYY-MM-DD (optional)
 * @returns {Promise<Array>} Array of daily summaries
 */
export async function getSleepHistory(uid, startDate, endDate) {
  const end = endDate || startDate;
  return request("/api/sleep/history", { uid, days: 14, endDate: end }, "GET");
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
 * @param {string} uid - Device/user ID
 * @param {Array<string>} dates - Array of YYYY-MM-DD dates
 * @returns {Promise<Array>}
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
