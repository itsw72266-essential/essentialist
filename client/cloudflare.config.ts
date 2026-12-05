import { bindings, defineConfig, defineWorker, exports } from "cf/config";

const WORKER_NAME = "essentialist-makeup-store";

export default defineConfig({
  worker: defineWorker({
    name: WORKER_NAME,
    entrypoint: "./worker/index.js",
    compatibilityDate: "2026-12-05",
    compatibilityFlags: ["nodejs_compat"],
    observability: {
      enabled: true,
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    exports: {
      // Holds the app's one real MongoDB connection — see
      // src/fullstack/db/MongoDBConnection.js for why this has to be a
      // Durable Object rather than a plain connection in the Worker itself.
      MongoDBConnection: exports.durableObject({ storage: "sqlite" }),
    },
    env: {
      ASSETS: bindings.assets(),
      VINEXT_KV_CACHE: bindings.kv({
        id: "f3e851690a004136abd4724b262bf9d0",
      }),
      MONGO_CONNECTION: bindings.durableObject({
        worker: WORKER_NAME,
        exportName: "MongoDBConnection",
      }),
    },
  }),
});
