// Cloudflare Workers' nodejs_compat runtime cannot resolve DNS SRV/TXT
// records, which `mongodb+srv://` requires to find the replica-set hosts.
// This resolves those records ourselves over DNS-over-HTTPS (fetch works
// fine in Workers) and rebuilds a standard `mongodb://` URI the driver can
// use without doing any DNS SRV lookups.

const DOH_ENDPOINT = "https://cloudflare-dns.com/dns-query";

async function dohLookup(name, type) {
  const url = `${DOH_ENDPOINT}?name=${encodeURIComponent(name)}&type=${type}`;
  const response = await fetch(url, {
    headers: { accept: "application/dns-json" },
  });
  if (!response.ok) {
    throw new Error(`DNS-over-HTTPS lookup failed for ${type} ${name}: ${response.status}`);
  }
  const data = await response.json();
  return Array.isArray(data.Answer) ? data.Answer : [];
}

function parseTxtOptions(txtAnswers) {
  const options = {};
  for (const answer of txtAnswers) {
    // TXT data comes back as a quoted string, e.g. "\"replicaSet=foo&authSource=admin\""
    const unquoted = String(answer.data || "").replace(/^"|"$/g, "");
    for (const pair of unquoted.split("&")) {
      const [key, value] = pair.split("=");
      if (key && value) options[key] = value;
    }
  }
  return options;
}

/**
 * Converts a mongodb+srv:// URI into a standard mongodb:// URI by resolving
 * the _mongodb._tcp SRV and TXT records over DNS-over-HTTPS. Pass-through
 * for non-SRV URIs.
 */
export async function resolveSrvConnectionString(uri) {
  if (!uri.startsWith("mongodb+srv://")) {
    return uri;
  }

  const withoutScheme = uri.slice("mongodb+srv://".length);
  const [credentialsAndHost, queryString = ""] = withoutScheme.split("?");
  const atIndex = credentialsAndHost.lastIndexOf("@");
  const credentials = atIndex >= 0 ? credentialsAndHost.slice(0, atIndex + 1) : "";
  const hostAndPath = atIndex >= 0 ? credentialsAndHost.slice(atIndex + 1) : credentialsAndHost;
  const slashIndex = hostAndPath.indexOf("/");
  const host = slashIndex >= 0 ? hostAndPath.slice(0, slashIndex) : hostAndPath;
  const path = slashIndex >= 0 ? hostAndPath.slice(slashIndex) : "";

  const srvAnswers = await dohLookup(`_mongodb._tcp.${host}`, "SRV");
  if (!srvAnswers.length) {
    throw new Error(`No SRV records found for _mongodb._tcp.${host}`);
  }

  const hosts = srvAnswers
    .map((answer) => {
      // SRV data format: "<priority> <weight> <port> <target>"
      const parts = String(answer.data).trim().split(/\s+/);
      const port = parts[2];
      const target = parts[3]?.replace(/\.$/, "");
      return target ? `${target}:${port}` : null;
    })
    .filter(Boolean)
    .join(",");

  const txtAnswers = await dohLookup(host, "TXT").catch(() => []);
  const txtOptions = parseTxtOptions(txtAnswers);

  const params = new URLSearchParams(queryString);
  for (const [key, value] of Object.entries(txtOptions)) {
    if (!params.has(key)) params.set(key, value);
  }
  if (!params.has("ssl") && !params.has("tls")) params.set("tls", "true");

  const finalQuery = params.toString();
  return `mongodb://${credentials}${hosts}${path}${finalQuery ? `?${finalQuery}` : ""}`;
}
