// Safe accessor for the Cloudflare Workers runtime `env` object. Resolves to
// null outside a real Workers runtime (e.g. local `vite dev`, where the
// `cloudflare:workers` built-in module doesn't exist) so the same code path
// can degrade gracefully in local development.

let envPromise;

export function getCloudflareEnv() {
  if (envPromise === undefined) {
    envPromise = import("cloudflare:workers")
      .then((mod) => mod.env ?? null)
      .catch(() => null);
  }
  return envPromise;
}
