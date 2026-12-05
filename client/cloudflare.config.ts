import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "essentialist-makeup-store",
    entrypoint: "vinext/server/fetch-handler",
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
    env: {
      ASSETS: bindings.assets(),
      VINEXT_KV_CACHE: bindings.kv({
        id: "f3e851690a004136abd4724b262bf9d0",
      }),
    },
  }),
});
