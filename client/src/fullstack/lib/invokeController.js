/**
 * Run Express-shaped (req, res) controllers inside Next Route Handlers.
 */

import { parse as parseCookie } from "cookie";

import { getCloudflareEnv } from "../db/cloudflareRuntime.js";
import { getControllerName } from "../db/controllerRegistry.js";
import { connectMongo } from "../db/mongoose.js";
import { findBlockingDuplicateOrder } from "./duplicateOrderCheck.js";
import { getIdempotencyHeaderValue, tryAcquireIdempotencyKey } from "./idempotency.js";
import { enforceRateLimit } from "./rateLimiterMemory.js";

/**
 * Runs the controller for the common case (no idempotency/duplicate-order
 * guard — those still need their own direct DB connection ahead of the
 * handler, see below, and aren't worth the added RPC complexity for the
 * lower-traffic checkout path yet).
 *
 * In production this routes through the MongoDBConnection Durable Object,
 * which holds the app's one real, long-lived MongoDB connection — a Worker
 * isolate is torn down between requests, which the MongoDB driver's
 * persistent background connection/heartbeat model can't survive. Local dev
 * (no Cloudflare runtime) connects directly instead, same as a normal Node
 * server, since there's no isolate teardown to worry about there.
 */
async function runHandler(handler, finalReq) {
  const env = await getCloudflareEnv();
  if (env) {
    if (!env.MONGO_CONNECTION) {
      throw new Error(
        "MONGO_CONNECTION Durable Object binding is missing from the Worker env",
      );
    }
    // Not handler.name: production minification renames a function's
    // intrinsic .name (e.g. to "m"), which no longer matches what
    // controllerRegistry.js registered it under inside the Durable Object.
    const handlerName = await getControllerName(handler);
    const id = env.MONGO_CONNECTION.idFromName("primary");
    const stub = env.MONGO_CONNECTION.get(id);
    return stub.invoke(handlerName, finalReq);
  }

  await connectMongo();
  const res = createExpressResponse();
  await handler(finalReq, res);
  return res.getResult();
}

/**
 * Runs a controller directly, in-process — no HTTP involved. Use this from
 * Server Components / server-side data helpers instead of fetch()-ing this
 * app's own `/api/next/*` routes.
 *
 * A Server Component's data fetch that calls `fetch("https://this-same-
 * domain/api/next/...")` is a self-fetch: the Worker serving the original
 * page request opens a new HTTP connection back to its own public hostname
 * from inside itself. Cloudflare's edge doesn't special-case this as a fast
 * in-process shortcut — it's a real loopback subrequest, and in production
 * it reliably comes back as a 522 ("connection timed out"), breaking every
 * page that depends on it (category/subcategory listings, product detail,
 * blog detail, home page carousels). Calling the controller directly here
 * goes through the exact same Durable Object RPC path `runHandler` already
 * uses for ordinary Route Handler requests, just without a Request object
 * to parse — the caller passes plain query/body/params directly.
 */
export async function callControllerDirect(
  handler,
  { method = "GET", body = {}, query = {}, params = {}, headers = {}, cookies = {} } = {},
) {
  const req = { method, url: "", body, query, headers, params, cookies };
  return runHandler(handler, req);
}

export function createExpressLikeRequest(nextRequest, parsedBody = {}, routeParams = {}) {
  const url = new URL(nextRequest.url);
  const headers = {};
  nextRequest.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  const cookieHeader = nextRequest.headers.get("cookie") || "";
  // `cookie`'s parse() returns a null-prototype object (Object.create(null)).
  // structuredClone and JSON.stringify both tolerate that, but the Durable
  // Object RPC serializer used by MongoDBConnection does not — it rejects
  // it with "DataCloneError: Could not serialize object of type". Spreading
  // into a plain object keeps the same keys/values with a normal prototype.
  const cookies = { ...parseCookie(cookieHeader) };
  return {
    method: nextRequest.method,
    url: nextRequest.url,
    body: parsedBody,
    query: Object.fromEntries(url.searchParams.entries()),
    headers,
    params: routeParams,
    cookies,
  };
}

export function createExpressResponse() {
  let statusCode = 200;
  let bodyPayload = null;
  const res = {
    status(code) {
      statusCode = Number(code) || 200;
      return res;
    },
    json(obj) {
      bodyPayload = obj;
      return res;
    },
    set() {
      return res;
    },
    getResult() {
      return { status: statusCode, body: bodyPayload };
    },
  };
  return res;
}

/**
 * @param {(req: object, res: object) => Promise<void>} handler
 * @param {Request} nextRequest
 * @param {{
 *   body?: object,
 *   routeParams?: object,
 *   userId?: string | null,
 *   idempotencyPrefix?: string,
 *   duplicateOrderGuard?: boolean,
 *   idempotencyTtlSeconds?: number,
 *   rateLimitKind?: "orders" | "payments" | "webhooks",
 * }} [opts]
 */
export async function invokeController(handler, nextRequest, opts = {}) {
  if (opts.rateLimitKind) {
    const limited = await enforceRateLimit(opts.rateLimitKind, nextRequest);
    if (limited) {
      const res = createExpressResponse();
      res.status(limited.status).json(limited.body);
      return res.getResult();
    }
  }

  let body = opts.body;
  if (body === undefined) {
    const method = nextRequest.method;
    if (method === "GET" || method === "HEAD") {
      body = {};
    } else {
      try {
        const text = await nextRequest.text();
        body = text ? JSON.parse(text) : {};
      } catch {
        body = {};
      }
    }
  }

  const req = createExpressLikeRequest(nextRequest, body, opts.routeParams ?? {});
  const finalReq = "userId" in opts ? { ...req, userId: opts.userId } : req;

  const {
    idempotencyPrefix,
    duplicateOrderGuard,
    idempotencyTtlSeconds = 300,
  } = opts;

  let idemRelease = null;
  if (idempotencyPrefix) {
    const headerKey = getIdempotencyHeaderValue(finalReq.headers);
    if (!headerKey) {
      const res = createExpressResponse();
      res.status(400).json({
        message: "X-Idempotency-Key header is required.",
        error: true,
        success: false,
      });
      return res.getResult();
    }
    const storageKey = `${idempotencyPrefix}:${headerKey}`;
    const slot = await tryAcquireIdempotencyKey(storageKey, idempotencyTtlSeconds);
    if (!slot) {
      const res = createExpressResponse();
      res.status(409).json({
        message:
          "Duplicate request detected. Last attempt is still being processed.",
        error: true,
        success: false,
      });
      return res.getResult();
    }
    idemRelease = slot.release;
  }

  try {
    let result;
    if (duplicateOrderGuard) {
      // Still on the direct in-Worker connection: the duplicate-order check
      // ahead of the handler needs its own DB access too, and isn't worth
      // the added RPC complexity for the lower-traffic checkout path yet.
      await connectMongo();
      const dup = await findBlockingDuplicateOrder(body, finalReq.userId ?? null);
      if (dup) {
        if (idemRelease) await idemRelease();
        const res = createExpressResponse();
        res.status(dup.status).json(dup.body);
        return res.getResult();
      }
      const res = createExpressResponse();
      await handler(finalReq, res);
      result = res.getResult();
    } else {
      result = await runHandler(handler, finalReq);
    }

    if (idemRelease && result.status >= 500) {
      await idemRelease();
    }
    return result;
  } catch (err) {
    if (idemRelease) await idemRelease();
    throw err;
  }
}
