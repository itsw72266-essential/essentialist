// Maps every exported (req, res) controller function to its own export
// name, so the Durable Object (see MongoDBConnection.js) can look a handler
// up by name. RPC calls can only exchange plain serializable data, not
// function references, so invokeController.js sends `handler.name` across
// the RPC boundary instead of the function itself.
const controllerModules = import.meta.glob("../controllers/**/*.js", {
  eager: true,
});

const registry = Object.create(null);
for (const mod of Object.values(controllerModules)) {
  for (const [name, value] of Object.entries(mod)) {
    if (typeof value === "function") {
      registry[name] = value;
    }
  }
}

export function getRegisteredController(name) {
  const handler = registry[name];
  if (!handler) {
    throw new Error(`No controller registered under the name "${name}"`);
  }
  return handler;
}
