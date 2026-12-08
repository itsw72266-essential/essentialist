import { PayunitClient } from "@payunit/nodejs-sdk";

let _cached;
let _credentials;

/** Lazy client so Next can build without Payunit env; returns null if not configured. */
export function getPayunitClient() {
  if (_cached !== undefined) return _cached;
  const apiKey = process.env.PAYUNIT_API_KEY?.trim();
  const apiUsername = process.env.PAYUNIT_API_USERNAME?.trim();
  const apiPassword = process.env.PAYUNIT_API_PASSWORD?.trim();
  if (!apiKey || !apiUsername || !apiPassword) {
    _cached = null;
    _credentials = null;
    return null;
  }
  _credentials = {
    apiKey,
    apiUsername,
    apiPassword,
    mode: process.env.PAYUNIT_MODE || "test",
  };
  try {
    _cached = new PayunitClient({
      apiKey,
      apiUsername,
      apiPassword,
      mode: _credentials.mode,
      baseURL: "https://gateway.payunit.net",
      timeout: 10000,
    });
  } catch (e) {
    console.error("[payunit] init failed", e);
    _cached = null;
  }
  return _cached;
}

const PAYUNIT_BASE_URL = "https://gateway.payunit.net/api";

// The @payunit/nodejs-sdk talks to the gateway through axios' Node (http/https
// module) adapter. Under Cloudflare Workers' `nodejs_compat` layer that
// adapter is only partially supported and intermittently fails outbound
// requests to this host with opaque errors ("Unable to parse response
// body: error code: ..."), even though the same credentials work fine from
// a regular Node server. Workers' native `fetch` does not go through that
// polyfilled layer, so collections calls are made directly with `fetch`
// instead of via the SDK to avoid that failure mode.
async function payunitFetch(path, { method = "GET", body } = {}) {
  const credentials = _credentials;
  if (!credentials) {
    const err = new Error("Payunit is not configured.");
    err.statusCode = 503;
    throw err;
  }

  const auth = Buffer.from(
    `${credentials.apiUsername}:${credentials.apiPassword}`
  ).toString("base64");

  const response = await fetch(`${PAYUNIT_BASE_URL}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Basic ${auth}`,
      "x-api-key": credentials.apiKey,
      mode: credentials.mode,
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const rawText = await response.text();
  let data;
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    const err = new Error(
      `Payunit returned a non-JSON response (HTTP ${response.status}).`
    );
    err.statusCode = response.status >= 400 ? response.status : 502;
    throw err;
  }

  if (!response.ok || data?.status === "FAILED") {
    const err = new Error(
      data?.message || `Payunit request failed (HTTP ${response.status}).`
    );
    err.statusCode = response.status >= 400 ? response.status : 502;
    throw err;
  }

  return data?.data ?? data;
}

export const payunitCollections = {
  initiatePayment(payload) {
    return payunitFetch("/gateway/initialize", { method: "POST", body: payload });
  },
  getTransactionStatus(transactionId) {
    return payunitFetch(`/gateway/paymentstatus/${transactionId}`);
  },
};
