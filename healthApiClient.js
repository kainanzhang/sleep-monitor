import crypto from "node:crypto";

function buildSignature(params, secret) {
  const sorted = Object.keys(params)
    .filter((key) => key !== "sign" && params[key] !== undefined && params[key] !== null && params[key] !== "")
    .sort()
    .map((key) => `${key}=${params[key]}`);

  sorted.push(`secret=${secret}`);
  const raw = sorted.join("&");
  return crypto.createHash("md5").update(raw, "utf8").digest("hex").toUpperCase();
}

function normalizeBaseUrl(baseUrl) {
  return typeof baseUrl === "string" ? baseUrl.replace(/\/+$/, "") : undefined;
}

function buildRequestParams(input, { appkey, secret }) {
  const timestamp = String(input.timestamp ?? Date.now());
  const params = {
    ...input,
    appkey,
    timestamp,
  };
  params.sign = buildSignature(params, secret);
  return params;
}

function toQueryString(params) {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    searchParams.set(key, String(value));
  }
  return searchParams.toString();
}

async function requestJson(url) {
  const response = await fetch(url, {
    method: "GET",
    headers: {
      accept: "application/json",
    },
  });

  const text = await response.text();
  let payload;
  try {
    payload = text ? JSON.parse(text) : {};
  } catch {
    payload = {
      code: response.status,
      msg: "Non-JSON response returned by upstream service",
      data: text,
    };
  }

  if (!response.ok && typeof payload === "object" && payload) {
    payload.httpStatus = response.status;
  }

  return payload;
}

export class HealthApiClient {
  constructor({
    baseUrl,
    appkey,
    secret,
    db,
    deviceParam = "id",
  }) {
    this.baseUrl = normalizeBaseUrl(baseUrl);
    this.appkey = appkey;
    this.secret = secret;
    this.db = db;
    this.deviceParam = deviceParam;
  }

  ensureConfigured() {
    if (!this.baseUrl) throw new Error("HECARAY_BASE_URL is required");
    if (!this.appkey) throw new Error("HECARAY_APPKEY is required");
    if (!this.secret) throw new Error("HECARAY_SECRET is required");
  }

  async dailyReport({ deviceId, date, db }) {
    this.ensureConfigured();
    if (!deviceId) throw new Error("deviceId is required");
    if (!date) throw new Error("date is required");
    const resolvedDb = db ?? this.db;
    if (!resolvedDb) throw new Error("db is required");

    const params = buildRequestParams(
      {
        [this.deviceParam]: deviceId,
        db: resolvedDb,
        date,
      },
      { appkey: this.appkey, secret: this.secret }
    );

    return requestJson(`${this.baseUrl}/dailyreport?${toQueryString(params)}`);
  }

  async periodReport({ deviceId, startDate, endDate, db }) {
    this.ensureConfigured();
    if (!deviceId) throw new Error("deviceId is required");
    if (!startDate) throw new Error("startDate is required");
    if (!endDate) throw new Error("endDate is required");
    const resolvedDb = db ?? this.db;
    if (!resolvedDb) throw new Error("db is required");

    const params = buildRequestParams(
      {
        [this.deviceParam]: deviceId,
        db: resolvedDb,
        start_date: startDate,
        end_date: endDate,
      },
      { appkey: this.appkey, secret: this.secret }
    );

    return requestJson(`${this.baseUrl}/periodreport?${toQueryString(params)}`);
  }

  async reportIndex({ deviceId, startDate, endDate, db }) {
    this.ensureConfigured();
    if (!deviceId) throw new Error("deviceId is required");
    if (!startDate) throw new Error("startDate is required");
    if (!endDate) throw new Error("endDate is required");
    const resolvedDb = db ?? this.db;
    if (!resolvedDb) throw new Error("db is required");

    const params = buildRequestParams(
      {
        [this.deviceParam]: deviceId,
        db: resolvedDb,
        start_date: startDate,
        end_date: endDate,
      },
      { appkey: this.appkey, secret: this.secret }
    );

    return requestJson(`${this.baseUrl}/reportindex?${toQueryString(params)}`);
  }

  async fullReport({ deviceId, date, db, target }) {
    this.ensureConfigured();
    if (!deviceId) throw new Error("deviceId is required");
    if (!date) throw new Error("date is required");
    if (!target) throw new Error("target is required");
    const resolvedDb = db ?? this.db;
    if (!resolvedDb) throw new Error("db is required");

    const params = buildRequestParams(
      {
        [this.deviceParam]: deviceId,
        db: resolvedDb,
        date,
        target,
      },
      { appkey: this.appkey, secret: this.secret }
    );

    return requestJson(`${this.baseUrl}/fullreport?${toQueryString(params)}`);
  }
}
