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

async function buildRegistry() {
  const registry = Object.create(null);
  const modules = await Promise.all(
    Object.values(moduleLoaders).map((load) => load()),
  );
  for (const mod of modules) {
    for (const [name, value] of Object.entries(mod)) {
      if (typeof value === "function") {
        registry[name] = value;
      }
    }
  }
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
