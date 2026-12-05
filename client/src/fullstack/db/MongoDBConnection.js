import { DurableObject } from "cloudflare:workers";

import { getRegisteredController } from "./controllerRegistry.js";
import { connectMongo } from "./mongoose.js";

// RPC uses the structured clone algorithm, not JSON.stringify — it never
// calls .toJSON(), so BSON ObjectId (and similar) instances commonly left in
// a .lean() query's result (e.g. _id fields) fail to cross the RPC boundary
// with "DataCloneError: ... does not support serialization". A JSON
// round-trip matches what NextResponse.json() always did implicitly for
// these same responses before the Durable Object existed.
function toPlainJson(value) {
  return value === null || value === undefined
    ? value
    : JSON.parse(JSON.stringify(value));
}

/**
 * Holds the app's one real MongoDB connection.
 *
 * A Cloudflare Worker isolate is torn down between requests, which is fatal
 * for the MongoDB driver: it keeps persistent background connection-pool and
 * heartbeat timers alive indefinitely, and those get silently killed/orphaned
 * once the request that created them ends (surfacing as "Worker hung" kills
 * and "promise resolved from a different request context" warnings).
 *
 * A Durable Object instance is long-lived across many requests instead, so
 * this is the only place in the app where mongoose's persistent connection
 * model is actually safe to run.
 */
export class MongoDBConnection extends DurableObject {
  /**
   * Runs an existing Express-shaped (req, res) controller, looked up by its
   * exported function name (see controllerRegistry.js) since RPC can only
   * exchange plain serializable data, not function references.
   */
  async invoke(handlerName, req) {
    try {
      await connectMongo();
      const handler = await getRegisteredController(handlerName);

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
      };

      await handler(req, res);

      return { status: statusCode, body: toPlainJson(bodyPayload) };
    } catch (error) {
      // An uncaught error here would otherwise escape invoke() as a raw
      // exception, which the RPC layer then has to serialize back across
      // the boundary itself — and MongoDB driver errors (connection/timeout
      // errors especially) commonly carry non-plain internals (sockets,
      // getters, etc.) that fail exactly the same way a non-plain response
      // body would. Converting to a plain error response here keeps every
      // failure mode on the same, known-serializable shape.
      return {
        status: 500,
        body: {
          message: error?.message ? String(error.message) : String(error),
          error: true,
          success: false,
        },
      };
    }
  }
}
