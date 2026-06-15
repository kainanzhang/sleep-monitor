/**
 * Test Qinglan getDeviceInfo API
 * GET https://qinglanst.com/prod-api/thirdparty/v2/getDeviceInfo
 * Rate limit: 3 calls/minute per IP
 */

require('dotenv').config();
const crypto = require('crypto');

const APP_KEY = process.env.REACT_APP_QINGLAN_APP_KEY || '';
const APP_SECRET = process.env.REACT_APP_QINGLAN_APP_SECRET || '';
const BASE_URL = process.env.REACT_APP_QINGLAN_API_URL || 'https://qinglanst.com/prod-api/thirdparty/v2';

function sha1(str) {
  return crypto.createHash('sha1').update(str, 'utf8').digest('hex').toUpperCase();
}

function buildSignedHeaders(queryParams = {}) {
  const timestamp = Math.floor(Date.now() / 1000);
  const keys = Object.keys(queryParams).filter(k => k !== 'sign').sort();
  const pairs = keys.map(k => `${k}=${queryParams[k]}#`).join('');
  const signStr = `${APP_SECRET}#${timestamp}#${pairs}`;
  const signature = sha1(signStr);
  return {
    appid: APP_KEY,
    timestamp: String(timestamp),
    signature,
  };
}

async function getDeviceInfo(deviceType) {
  const queryParams = deviceType ? { deviceType } : {};
  const qs = deviceType ? `?deviceType=${deviceType}` : '';
  const url = `${BASE_URL}/getDeviceInfo${qs}`;
  const headers = buildSignedHeaders(queryParams);

  console.log(`\n--- getDeviceInfo${deviceType ? ` (deviceType=${deviceType})` : ''} ---`);
  console.log(`URL: ${url}`);

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers,
    });
    const text = await res.text();
    console.log(`Status: ${res.status}`);
    try {
      const json = JSON.parse(text);
      console.log('Response:', JSON.stringify(json, null, 2));
      return json;
    } catch {
      console.log(`Response: ${text.slice(0, 500)}`);
      return null;
    }
  } catch (e) {
    console.log(`Error: ${e.message}`);
    return null;
  }
}

async function trySleepReport(label, body, signFn, hashFn = sha1, contentType = 'application/json') {
  const url = `${BASE_URL}/report`;
  const ts = Math.floor(Date.now() / 1000);
  const signStr = signFn(body, APP_SECRET, ts);
  const signature = hashFn(signStr);
  const headers = {
    appid: APP_KEY,
    timestamp: String(ts),
    signature,
  };

  console.log(`\n--- getSleepReport: ${label} ---`);
  console.log(`SignStr: ${signStr}`);
  console.log(`URL    : ${url}`);

  let fetchBody;
  if (contentType === 'application/json') {
    fetchBody = JSON.stringify(body);
  } else {
    fetchBody = new URLSearchParams(body).toString();
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': contentType, ...headers },
      body: fetchBody,
    });
    const text = await res.text();
    console.log(`Status : ${res.status}`);
    try {
      const json = JSON.parse(text);
      console.log('Response:', JSON.stringify(json, null, 2));
      return json;
    } catch {
      console.log(`Response: ${text.slice(0, 500)}`);
      return null;
    }
  } catch (e) {
    console.log(`Error  : ${e.message}`);
    return null;
  }
}

function javaSignStr(body, secret, ts) {
  const keys = Object.keys(body).filter(k => k !== 'sign').sort();
  const pairs = keys.map(k => `${k}=${body[k]}#`).join('');
  return `${secret}#${ts}#${pairs}`;
}
function unsortedSignStr(body, secret, ts) {
  const pairs = Object.keys(body).map(k => `${k}=${body[k]}#`).join('');
  return `${secret}#${ts}#${pairs}`;
}
function rawJsonSignStr(body, secret, ts) {
  return `${secret}#${ts}#${JSON.stringify(body)}`;
}
function nonceSignStr(body, secret, ts) {
  const nonce = Math.random().toString(36).slice(2, 10);
  const keys = Object.keys(body).filter(k => k !== 'sign').sort();
  const pairs = keys.map(k => `${k}=${body[k]}#`).join('');
  return `${secret}#${ts}#${pairs}nonce=${nonce}#`;
}
function onlyUidSignStr(body, secret, ts) {
  return `${secret}#${ts}#uid=${body.uid}#`;
}
function ampersandSignStr(body, secret, ts) {
  const keys = Object.keys(body).filter(k => k !== 'sign').sort();
  const pairs = keys.map(k => `${k}=${body[k]}`).join('&');
  return `${secret}#${ts}#${pairs}`;
}

async function main() {
  console.log('========================================');
  console.log(' Qinglan API Test');
  console.log('========================================');
  console.log(`App Key : ${APP_KEY ? APP_KEY.slice(0, 8) + '****' : 'NOT SET'}`);
  console.log(`Base URL: ${BASE_URL}`);
  console.log('');

  if (!APP_KEY || !APP_SECRET) {
    console.error('ERROR: App Key or Secret not set in .env');
    process.exit(1);
  }

  // Test 1: all devices
  await getDeviceInfo();

  // Test 2: radar devices (type 1)
  // NOTE: skipped to avoid rate limit (max 3/min)
  // await getDeviceInfo('1');

  // Test 3: sleep report — FDFC9B1C9583 only, with version 2.1
  // NOTE: docs say parameter is 'uids' (Array<String>), not 'uid' (String)
  const date = '2026-05-06';
  const bodyV2 = { uids: ['FDFC9B1C9583'], date };
  const bodyV21 = { uids: ['FDFC9B1C9583'], date, version: '2.1' };

  await trySleepReport('FDFC9B1C9583 v2.0 default', bodyV2, javaSignStr);
  await trySleepReport('FDFC9B1C9583 v2.1 eye-movement', bodyV21, javaSignStr);

  console.log('\n========================================');
  console.log(' Test complete');
  console.log('========================================');
}

main().catch(console.error);
