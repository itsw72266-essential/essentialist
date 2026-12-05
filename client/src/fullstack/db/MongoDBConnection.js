import { DurableObject } from "cloudflare:workers";

import { getRegisteredController } from "./controllerRegistry.js";
import { connectMongo } from "./mongoose.js";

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

    // RPC uses the structured clone algorithm, not JSON.stringify — it never
    // calls .toJSON(), so BSON ObjectId (and similar) instances commonly left
    // in a .lean() query's result (e.g. _id fields) fail to cross the RPC
    // boundary with "DataCloneError: ... does not support serialization".
    // A JSON round-trip here matches what NextResponse.json() always did
    // implicitly for these same responses before the Durable Object existed.
    const serializableBody =
      bodyPayload === null || bodyPayload === undefined
        ? bodyPayload
        : JSON.parse(JSON.stringify(bodyPayload));

    return { status: statusCode, body: serializableBody };
  }
}
