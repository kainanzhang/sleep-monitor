import http from "node:http";
import { HealthApiClient } from "./healthApiClient.js";

function jsonResponse(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
  });
  res.end(JSON.stringify(payload, null, 2));
}

function textResponse(res, statusCode, body) {
  res.writeHead(statusCode, {
    "content-type": "text/plain; charset=utf-8",
  });
  res.end(body);
}

function firstNonEmpty(...values) {
  for (const value of values) {
    if (value !== undefined && value !== null && String(value).trim() !== "") return String(value).trim();
  }
  return undefined;
}

function normalizeDate(value) {
  if (!value) return undefined;
  const text = String(value).trim();
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(text)) {
    const [year, month, day] = text.split("-");
    return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
  }
  return text;
}

function createClientFromEnv() {
  return new HealthApiClient({
    baseUrl: process.env.HECARAY_BASE_URL ?? "http://59.110.175.77:4879",
    appkey: process.env.HECARAY_APPKEY,
    secret: process.env.HECARAY_SECRET,
    db: process.env.HECARAY_DEFAULT_DB,
    deviceParam: process.env.HECARAY_DEVICE_PARAM ?? "id",
  });
}

function requestUrl(req) {
  const host = req.headers.host ?? "127.0.0.1";
  return new URL(req.url ?? "/", `http://${host}`);
}

function badRequest(res, message, details = {}) {
  jsonResponse(res, 400, {
    code: 400,
    msg: message,
    data: -1,
    ...details,
  });
}

async function handleDailyReport(req, res, client) {
  const url = requestUrl(req);
  const deviceId = firstNonEmpty(url.searchParams.get("id"), url.searchParams.get("device_name"), url.searchParams.get("deviceId"));
  const date = normalizeDate(firstNonEmpty(url.searchParams.get("date")));
  const db = firstNonEmpty(url.searchParams.get("db"));

  if (!deviceId || !date) {
    return badRequest(res, "Missing required params: id/device_name and date");
  }

  const payload = await client.dailyReport({
    deviceId,
    date,
    db,
  });
  return jsonResponse(res, 200, payload);
}

async function handlePeriodReport(req, res, client) {
  const url = requestUrl(req);
  const deviceId = firstNonEmpty(url.searchParams.get("id"), url.searchParams.get("device_name"), url.searchParams.get("deviceId"));
  const startDate = normalizeDate(firstNonEmpty(url.searchParams.get("start_date"), url.searchParams.get("startDay")));
  const endDate = normalizeDate(firstNonEmpty(url.searchParams.get("end_date"), url.searchParams.get("endDay")));
  const db = firstNonEmpty(url.searchParams.get("db"));

  if (!deviceId || !startDate || !endDate) {
    return badRequest(res, "Missing required params: id/device_name, start_date, end_date");
  }

  const payload = await client.periodReport({
    deviceId,
    startDate,
    endDate,
    db,
  });
  return jsonResponse(res, 200, payload);
}

async function handleReportIndex(req, res, client) {
  const url = requestUrl(req);
  const deviceId = firstNonEmpty(url.searchParams.get("id"), url.searchParams.get("device_name"), url.searchParams.get("deviceId"));
  const startDate = normalizeDate(firstNonEmpty(url.searchParams.get("start_date"), url.searchParams.get("startDay")));
  const endDate = normalizeDate(firstNonEmpty(url.searchParams.get("end_date"), url.searchParams.get("endDay")));
  const db = firstNonEmpty(url.searchParams.get("db"));

  if (!deviceId || !startDate || !endDate) {
    return badRequest(res, "Missing required params: id/device_name, start_date, end_date");
  }

  const payload = await client.reportIndex({
    deviceId,
    startDate,
    endDate,
    db,
  });
  return jsonResponse(res, 200, payload);
}

async function handleFullReport(req, res, client) {
  const url = requestUrl(req);
  const deviceId = firstNonEmpty(url.searchParams.get("id"), url.searchParams.get("device_name"), url.searchParams.get("deviceId"));
  const date = normalizeDate(firstNonEmpty(url.searchParams.get("date")));
  const target = firstNonEmpty(url.searchParams.get("target"));
  const db = firstNonEmpty(url.searchParams.get("db"));

  if (!deviceId || !date || !target) {
    return badRequest(res, "Missing required params: id/device_name, date, target");
  }

  const payload = await client.fullReport({
    deviceId,
    date,
    db,
    target,
  });
  return jsonResponse(res, 200, payload);
}

async function main() {
  const port = Number(process.env.PORT ?? 3000);
  const client = createClientFromEnv();

  const server = http.createServer(async (req, res) => {
    try {
      const url = requestUrl(req);

      if (req.method === "GET" && url.pathname === "/") {
        return textResponse(
          res,
          200,
          [
            "Hecaray health report backend is running.",
            "",
            "Endpoints:",
            "GET /dailyreport?id=...&date=...&db=...",
            "GET /periodreport?id=...&start_date=...&end_date=...&db=...",
            "GET /reportindex?id=...&start_date=...&end_date=...&db=...",
            "GET /fullreport?id=...&date=...&target=...&db=...",
          ].join("\n")
        );
      }

      if (req.method === "GET" && url.pathname === "/dailyreport") {
        return await handleDailyReport(req, res, client);
      }

      if (req.method === "GET" && url.pathname === "/periodreport") {
        return await handlePeriodReport(req, res, client);
      }

      if (req.method === "GET" && url.pathname === "/reportindex") {
        return await handleReportIndex(req, res, client);
      }

      if (req.method === "GET" && url.pathname === "/fullreport") {
        return await handleFullReport(req, res, client);
      }

      jsonResponse(res, 404, {
        code: 404,
        msg: "Not found",
      });
    } catch (error) {
      jsonResponse(res, 500, {
        code: 500,
        msg: error instanceof Error ? error.message : "Unknown error",
      });
    }
  });

  server.listen(port, "127.0.0.1", () => {
    console.log(`Health API server listening on http://127.0.0.1:${port}`);
    console.log(`Using upstream ${process.env.HECARAY_BASE_URL ?? "http://59.110.175.77:4879"}`);
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
