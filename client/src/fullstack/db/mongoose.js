import mongoose from "mongoose";

import { resolveSrvConnectionString } from "./resolveSrvConnectionString.js";

const globalForMongoose = globalThis;

/** @type {{ conn: typeof mongoose | null; promise: Promise<typeof mongoose> | null; resolvedUri: string | null }} */
const cache = globalForMongoose._essentialistMongoose ?? {
  conn: null,
  promise: null,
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

/**
 * Connects once per server process (Next dev / Node runtime). Same DB URI as Express.
 *
 * On Cloudflare Workers, a pending connect() promise created by one request
 * can never settle for a later request (handle_cross_request_promise_resolution
 * drops it), so we only reuse an already-resolved connection across requests.
 * An in-flight promise is only awaited by the request that created it.
 */
export async function connectMongo() {
  const rawUri = process.env.MONGODB_URI?.trim();
  if (!rawUri) {
    throw new Error("MONGODB_URI is not set");
  }
  if (cache.conn) return cache.conn;

  // mongodb+srv:// requires DNS SRV/TXT lookups that the Workers runtime
  // can't do natively, so resolve it once (ourselves, over DNS-over-HTTPS)
  // and cache the plain mongodb:// result alongside the connection.
  const uri = cache.resolvedUri ?? (await resolveSrvConnectionString(rawUri));
  cache.resolvedUri = uri;

  const promise = mongoose
    .connect(uri, mongoOptions)
    .then(() => mongoose)
    .catch((error) => {
      if (cache.promise === promise) {
        cache.promise = null;
      }
      throw error;
    });
  cache.promise = promise;

  const conn = await promise;
  cache.conn = conn;
  return conn;
}

export function getMongoReadyState() {
  return mongoose.connection.readyState;
}
