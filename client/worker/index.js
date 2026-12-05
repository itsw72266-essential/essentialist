// Custom Worker entry (vinext's own supported extension point for this —
// see resolveWorkerEntry()/workerEntryWarning() in vinext's init-cloudflare).
// Re-exports vinext's own handler so every page/route still works exactly as
// before, and additionally exports the MongoDBConnection Durable Object
// class so Cloudflare can route requests to it (see cloudflare.config.ts for
// the matching `exports`/`env` bindings).
export { default } from "vinext/server/fetch-handler";
export * from "vinext/server/fetch-handler";
export { MongoDBConnection } from "../src/fullstack/db/MongoDBConnection.js";
