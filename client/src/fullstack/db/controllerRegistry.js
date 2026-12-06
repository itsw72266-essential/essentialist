// Maps every exported (req, res) controller function to its own export
// name, so the Durable Object (see MongoDBConnection.js) can look a handler
// up by name. RPC calls can only exchange plain serializable data, not
// function references, so invokeController.js sends `handler.name` across
// the RPC boundary instead of the function itself.
//
// Deliberately lazy: importing every controller (and everything each one
// statically imports — mongoose models, bcrypt, Stripe/Twilio clients, etc.)
// eagerly at module load time blew the Worker's startup CPU budget and
// failed deploy validation outright ("Script startup exceeded CPU time
// limit"). Loading happens on first actual use, during request handling
// (which has its own, far larger CPU budget), not at startup.
const moduleLoaders = import.meta.glob("../controllers/**/*.js");

let registryPromise = null;
let namesByFunction = null;

async function buildRegistry() {
  const registry = Object.create(null);
  const names = new WeakMap();
  const modules = await Promise.all(
    Object.values(moduleLoaders).map((load) => load()),
  );
  for (const mod of modules) {
    for (const [name, value] of Object.entries(mod)) {
      if (typeof value === "function") {
        registry[name] = value;
        names.set(value, name);
      }
    }
  }
  namesByFunction = names;
  return registry;
}

export async function getRegisteredController(name) {
  if (!registryPromise) {
    registryPromise = buildRegistry();
  }
  const registry = await registryPromise;
  const handler = registry[name];
  if (!handler) {
    throw new Error(`No controller registered under the name "${name}"`);
  }
  return handler;
}

/**
 * Resolves a controller function back to its own export name. Production
 * minification renames a function's intrinsic `.name` property (e.g. to a
 * short mangled identifier), so invokeController.js can't use `handler.name`
 * to build the RPC call into the Durable Object — it would send the wrong,
 * mangled name and every lookup above would fail with "No controller
 * registered under the name ...". ESM export keys are never renamed by
 * minifiers (doing so would break the module's public contract), so this
 * reverse lookup — built from the same export scan as the registry above —
 * stays correct regardless of minification.
 */
export async function getControllerName(fn) {
  if (!registryPromise) {
    registryPromise = buildRegistry();
  }
  await registryPromise;
  const name = namesByFunction.get(fn);
  if (!name) {
    throw new Error(
      "Controller function is not a named export from src/fullstack/controllers/**/*.js — it can't be routed through the MongoDBConnection Durable Object",
    );
  }
  return name;
}
