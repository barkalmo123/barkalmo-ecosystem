import http from "node:http";
import https from "node:https";

const MODULES = Object.freeze({
  "community": "BARKALMO_MODULE_COMMUNITY_UPSTREAM",
  "community-hub": "BARKALMO_MODULE_COMMUNITY_UPSTREAM",
  "lms-school": "BARKALMO_MODULE_LMS_SCHOOL_UPSTREAM",
  "careers": "BARKALMO_MODULE_CAREERS_UPSTREAM",
  "code-studio": "BARKALMO_MODULE_CODE_STUDIO_WEB_UPSTREAM",
  "ordering": "BARKALMO_MODULE_ORDERING_UPSTREAM",
  "rides": "BARKALMO_MODULE_ORDERING_UPSTREAM",
  "barkalmo-db": "BARKALMO_MODULE_DATABASE_UPSTREAM",
  "database": "BARKALMO_MODULE_DATABASE_UPSTREAM",
  "family": "BARKALMO_MODULE_FAMILY_UPSTREAM",
  "investor-platform": "BARKALMO_MODULE_INVESTOR_PLATFORM_UPSTREAM",
  "money-market": "BARKALMO_MODULE_INVESTOR_PLATFORM_UPSTREAM"
});

const PREFIX = "/digital/";

function moduleMatch(pathname) {
  if (typeof pathname !== "string" || !pathname.startsWith(PREFIX)) return null;
  const rest = pathname.slice(PREFIX.length);
  const slash = rest.indexOf("/");
  const id = (slash < 0 ? rest : rest.slice(0, slash)).toLowerCase();
  const suffix = slash < 0 ? "/" : rest.slice(slash);
  let envKey = MODULES[id];
  if (id === "code-studio" && (/^\/api(?:\/|$)/.test(suffix) || /^\/(?:ws|socket\.io)(?:\/|$)/.test(suffix))) {
    envKey = "BARKALMO_MODULE_CODE_STUDIO_API_UPSTREAM";
  }
  return envKey ? { id, envKey, legacyEnvKey: envKey.replace(/_UPSTREAM$/, "_LEGACY_HOSTS"), suffix } : null;
}

function joinPath(basePath, suffix) {
  const left = basePath.endsWith("/") ? basePath.slice(0, -1) : basePath;
  const right = suffix.startsWith("/") ? suffix : "/" + suffix;
  return (left || "") + right;
}

export function resolveModuleTarget(pathname, search = "", env = process.env) {
  const match = moduleMatch(pathname);
  if (!match) return null;
  const configured = env[match.envKey];
  if (!configured) return { ...match, unavailable: true, target: null };
  let upstream;
  try { upstream = new URL(configured); }
  catch { return { ...match, invalid: true, target: null }; }
  if (upstream.protocol !== "http:" && upstream.protocol !== "https:") {
    return { ...match, invalid: true, target: null };
  }
  const upstreamBasePath = upstream.pathname.replace(/\/$/, "");
  upstream.pathname = joinPath(upstream.pathname, match.suffix);
  upstream.search = search || "";
  upstream.hash = "";
  const legacyHosts = String(env[match.legacyEnvKey] || "").split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
  return { ...match, upstreamBasePath, target: Object.assign(upstream, { _upstreamBasePath: upstreamBasePath, _legacyHosts: legacyHosts }) };
}

function isAlreadyModulePrefixed(path, prefix) {
  const cleanPath = String(path || "").split(/[?#]/, 1)[0];
  const cleanPrefix = String(prefix || "").replace(/^\/+|\/+$/g, "");
  return cleanPath === cleanPrefix || cleanPath.startsWith(cleanPrefix + "/");
}

export function rewriteModuleText(body, contentType, prefix) {
  const type = String(contentType || "");
  if (!/^(text\/html|text\/css|text\/javascript|application\/(?:javascript|x-javascript|manifest\+json))\b/i.test(type)) return body;
  let rewritten = String(body).replace(/([\x22\x27\x60])\/(?!\/)([^ \x22\x27\x60]*)/g, (match, quote, path) => {
    if (isAlreadyModulePrefixed(path, prefix)) return match;
    return quote + prefix + "/" + path;
  });
  rewritten = rewritten.replace(/(\b(?:href|src|action|poster|data-[\w-]+)\s*=\s*)\/(?!\/)([^\s>]+)/gi, (match, start, path) => {
    if (isAlreadyModulePrefixed(path, prefix)) return match;
    return start + prefix + "/" + path;
  });
  rewritten = rewritten.replace(/(\burl\(\s*)\/(?!\/)([^)\s]+)/gi, (match, start, path) => {
    if (isAlreadyModulePrefixed(path, prefix)) return match;
    return start + prefix + "/" + path;
  });
  if (/^text\/html\b/i.test(type) && !/<base\b/i.test(rewritten)) {
    rewritten = rewritten.replace(/<head\b[^>]*>/i, head => head + '<base href="' + prefix + '/">');
  }
  return rewritten;
}
function transportFor(url) {
  return url.protocol === "https:" ? https : http;
}

function forwardedHeaders(headers, target, prefix, host) {
  const result = { ...headers };
  delete result.host;
  delete result["accept-encoding"];
  if (headers.upgrade) result.connection = "Upgrade";
  else delete result.connection;
  result.host = target.host;
  result["x-forwarded-host"] = host || "";
  result["x-forwarded-proto"] = "https";
  result["x-forwarded-prefix"] = prefix;
  return result;
}

function rewriteLocation(value, target, prefix, upstreamBasePath) {
  if (!value) return value;
  try {
    const resolved = new URL(value, target);
    if (resolved.origin === target.origin || (target._legacyHosts || []).includes(resolved.host.toLowerCase())) {
      const base = upstreamBasePath || "";
      const isWithinBase = base && (resolved.pathname === base || resolved.pathname.startsWith(base + "/"));
      const suffix = isWithinBase ? (resolved.pathname.slice(base.length) || "/") : resolved.pathname;
      return prefix + (suffix.startsWith("/") ? suffix : "/" + suffix) + resolved.search + resolved.hash;
    }
    return value;
  } catch {
    return value.startsWith("/") ? prefix + value : value;
  }
}

function rewriteResponseHeaders(headers, target, prefix) {
  const result = { ...headers };
  if (result.location) result.location = rewriteLocation(result.location, target, prefix, target._upstreamBasePath || "");
  if (typeof result["content-security-policy"] === "string") result["content-security-policy"] = result["content-security-policy"].replace(/base-uri\s+'none'/gi, "base-uri 'self'");
  const cookies = result["set-cookie"];
  if (Array.isArray(cookies)) {
    result["set-cookie"] = cookies.map(cookie => {
      let rewritten = cookie.replace(/;\s*Domain=[^;]*/i, "");
      if (/;\s*Path=/i.test(rewritten)) {
        rewritten = rewritten.replace(/;\s*Path=([^;]*)/i, (whole, path) => {
          let normalized = path.startsWith("/") ? path : "/" + path;
          const base = target._upstreamBasePath || "";
          if (base && (normalized === base || normalized.startsWith(base + "/"))) normalized = normalized.slice(base.length) || "/";
          return "; Path=" + prefix + (normalized === "/" ? "/" : normalized);
        });
      } else rewritten += "; Path=" + prefix + "/";
      return rewritten;
    });
  }
  return result;
}

export function createModulePathProxy({ env = process.env, logger = console } = {}) {
  function handleRequest(req, res) {
    const incoming = new URL(req.url || "/", "http://" + (req.headers.host || "localhost"));
    const route = resolveModuleTarget(incoming.pathname, incoming.search, env);
    if (!route) return false;
    const prefix = PREFIX + route.id;
    if (route.unavailable || route.invalid) {
      const code = route.invalid ? "MODULE_UPSTREAM_INVALID" : "MODULE_UPSTREAM_NOT_CONFIGURED";
      res.writeHead(route.invalid ? 500 : 503, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      res.end(JSON.stringify({ error: { code, module: route.id } }));
      return true;
    }
    const upstreamRequest = transportFor(route.target).request(route.target, {
      method: req.method,
      headers: forwardedHeaders(req.headers, route.target, prefix, req.headers.host)
    }, upstreamResponse => {
      const headers = rewriteResponseHeaders(upstreamResponse.headers, route.target, prefix);
      const contentType = String(upstreamResponse.headers["content-type"] || "");
      if (/^(text\/html|text\/css|text\/javascript|application\/(?:javascript|x-javascript|manifest\+json))\b/i.test(contentType)) {
        const chunks = [];
        let size = 0;
        upstreamResponse.on("data", chunk => {
          size += chunk.length;
          if (size > 5 * 1024 * 1024) {
            upstreamResponse.destroy();
            if (!res.headersSent) {
              res.writeHead(502, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
              res.end(JSON.stringify({ error: { code: "MODULE_TEXT_RESPONSE_TOO_LARGE", module: route.id } }));
            } else res.destroy();
            return;
          }
          chunks.push(chunk);
        });
        upstreamResponse.on("end", () => {
          if (res.destroyed || res.writableEnded) return;
          const body = Buffer.from(rewriteModuleText(Buffer.concat(chunks).toString("utf8"), contentType, prefix));
          delete headers["content-length"];
          delete headers.etag;
          delete headers["content-md5"];
          res.writeHead(upstreamResponse.statusCode || 502, headers);
          res.end(body);
        });
      } else {
        res.writeHead(upstreamResponse.statusCode || 502, headers);
        upstreamResponse.pipe(res);
      }
    });
    upstreamRequest.on("error", error => {
      logger.error?.("Barkalmo module proxy request failed", { module: route.id, code: error?.code || "UPSTREAM_ERROR" });
      if (!res.headersSent) {
        res.writeHead(502, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
        res.end(JSON.stringify({ error: { code: "MODULE_UPSTREAM_UNAVAILABLE", module: route.id } }));
      } else res.destroy(error);
    });
    req.pipe(upstreamRequest);
    return true;
  }

  function handleUpgrade(req, socket, head) {
    const incoming = new URL(req.url || "/", "http://" + (req.headers.host || "localhost"));
    const route = resolveModuleTarget(incoming.pathname, incoming.search, env);
    if (!route) return false;
    if (!route.target) {
      socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Type: text/plain\r\n\r\nModule upstream is not configured.");
      return true;
    }
    const upstreamRequest = transportFor(route.target).request(route.target, {
      method: "GET",
      headers: forwardedHeaders(req.headers, route.target, PREFIX + route.id, req.headers.host)
    });
    upstreamRequest.on("upgrade", (upstreamResponse, upstreamSocket, upstreamHead) => {
      const lines = ["HTTP/1.1 " + (upstreamResponse.statusCode || 101) + " " + (upstreamResponse.statusMessage || "Switching Protocols")];
      for (let i = 0; i < upstreamResponse.rawHeaders.length; i += 2) lines.push(upstreamResponse.rawHeaders[i] + ": " + upstreamResponse.rawHeaders[i + 1]);
      socket.write(lines.join("\r\n") + "\r\n\r\n");
      if (upstreamHead?.length) socket.write(upstreamHead);
      if (head?.length) upstreamSocket.write(head);
      socket.pipe(upstreamSocket);
      upstreamSocket.pipe(socket);
      upstreamSocket.on("error", () => socket.destroy());
      socket.on("error", () => upstreamSocket.destroy());
    });
    upstreamRequest.on("response", response => {
      response.resume();
      socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n");
    });
    upstreamRequest.on("error", () => socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n"));
    upstreamRequest.end();
    return true;
  }

  return Object.freeze({ handleRequest, handleUpgrade });
}

export const modulePathProxyConfig = MODULES;
