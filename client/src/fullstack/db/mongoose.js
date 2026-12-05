import mongoose from "mongoose";

import { resolveSrvConnectionString } from "./resolveSrvConnectionString.js";

const globalForMongoose = globalThis;

/** @type {{ conn: typeof mongoose | null; connecting: boolean; resolvedUri: string | null }} */
const cache = globalForMongoose._essentialistMongoose ?? {
  conn: null,
  connecting: false,
  resolvedUri: null,
};
globalForMongoose._essentialistMongoose = cache;

const mongoOptions = {
  autoIndex: process.env.NODE_ENV !== "production",
  serverSelectionTimeoutMS: 5_000,
  connectTimeoutMS: 5_000,
  socketTimeoutMS: 45_000,
  family: 4,
};

const CONCURRENT_CONNECT_WAIT_MS = 8_000;
const CONCURRENT_CONNECT_POLL_MS = 50;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Connects once per server process (Next dev / Node runtime). Same DB URI as Express.
 *
 * On Cloudflare Workers, a promise can only ever safely settle for the
 * request that created it — a concurrent request can't await another
 * request's in-flight connect() promise (handle_cross_request_promise_resolution
 * drops it, intermittently, once the originating request ends). So instead
 * of sharing a pending promise across requests, only one request "owns" the
 * connect attempt (via the synchronous `connecting` flag below — safe since
 * nothing else runs between the check and the flag being set on one isolate).
 * Any other concurrent request polls the shared connection state using a
 * promise it created itself.
 */
export async function connectMongo() {
  const rawUri = process.env.MONGODB_URI?.trim();
  if (!rawUri) {
    throw new Error("MONGODB_URI is not set");
  }
  if (cache.conn) return cache.conn;

  if (!cache.connecting) {
    cache.connecting = true;
    try {
      // mongodb+srv:// requires DNS SRV/TXT lookups that the Workers runtime
      // can't do natively, so resolve it once (ourselves, over DNS-over-HTTPS)
      // and cache the plain mongodb:// result alongside the connection.
      const uri = cache.resolvedUri ?? (await resolveSrvConnectionString(rawUri));
      cache.resolvedUri = uri;

      await mongoose.connect(uri, mongoOptions);
      cache.conn = mongoose;
      return mongoose;
    } finally {
      cache.connecting = false;
    }
  }

  // Another request on this isolate is already connecting. Don't await its
  // promise — poll the shared connection readyState with our own promise.
  const start = Date.now();
  while (mongoose.connection.readyState !== 1) {
    if (Date.now() - start > CONCURRENT_CONNECT_WAIT_MS) {
      throw new Error("Timed out waiting for MongoDB connection to become ready");
    }
    await wait(CONCURRENT_CONNECT_POLL_MS);
  }
  cache.conn = mongoose;
  return mongoose;
}

export function getMongoReadyState() {
  return mongoose.connection.readyState;
}
