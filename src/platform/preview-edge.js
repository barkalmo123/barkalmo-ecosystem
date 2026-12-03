import { createServer, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL("../../dist/", import.meta.url)));
const upstream = new URL(process.env.BARKALMO_ECOSYSTEM_API_UPSTREAM || "https://barkalmo-ecosystem-api.onrender.com");
const mime = {
  ".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",
  ".mjs":"text/javascript; charset=utf-8",".json":"application/json; charset=utf-8",".svg":"image/svg+xml",
  ".png":"image/png",".jpg":"image/jpeg",".jpeg":"image/jpeg",".webp":"image/webp",".gif":"image/gif",
  ".ico":"image/x-icon",".woff":"font/woff",".woff2":"font/woff2",".ttf":"font/ttf",
  ".pdf":"application/pdf",".webmanifest":"application/manifest+json",".txt":"text/plain; charset=utf-8"
};

function proxy(req, res) {
  const transport = upstream.protocol === "https:" ? httpsRequest : httpRequest;
  const headers = { ...req.headers, host: upstream.host, "x-forwarded-host": req.headers.host || "", "x-forwarded-proto": "https" };
  delete headers.origin;
  const target = new URL(req.url || "/", upstream);
  const outgoing = transport(target, { method: req.method, headers }, incoming => {
    res.writeHead(incoming.statusCode || 502, incoming.headers);
    incoming.pipe(res);
  });
  outgoing.on("error", error => {
    if (!res.headersSent) res.writeHead(502, { "content-type":"application/json; charset=utf-8", "cache-control":"no-store" });
    res.end(JSON.stringify({ error:"Ecosystem upstream is temporarily unavailable.", code:"UPSTREAM_UNAVAILABLE" }));
    console.error("API proxy error:", error.message);
  });
  req.pipe(outgoing);
}

async function staticFile(req, res) {
  if (req.method !== "GET" && req.method !== "HEAD") return false;
  const pathname = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname);
  if (pathname === "/") {
    const file = resolve(root, "index.html");
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) return false;
    res.writeHead(200, { "content-type":mime[".html"], "cache-control":"no-cache", "x-content-type-options":"nosniff" });
    if (req.method === "HEAD") res.end(); else createReadStream(file).pipe(res);
    return true;
  }
  const file = resolve(root, pathname.replace(/^\/+/, ""));
  if (file !== root && !file.startsWith(root + sep)) return false;
  try {
    const info = await stat(file);
    if (!info.isFile()) return false;
    res.writeHead(200, {
      "content-type":mime[extname(file).toLowerCase()] || "application/octet-stream",
      "content-length":String(info.size),
      "cache-control":/\/(assets|static)\//.test(pathname) ? "public, max-age=31536000, immutable" : "public, max-age=300",
      "x-content-type-options":"nosniff"
    });
    if (req.method === "HEAD") res.end(); else createReadStream(file).pipe(res);
    return true;
  } catch { return false; }
}

const server = createServer(async (req, res) => {
  try {
    if (await staticFile(req, res)) return;
    proxy(req, res);
  } catch (error) {
    console.error("Preview edge request failed:", error);
    if (!res.headersSent) res.writeHead(400, { "content-type":"text/plain; charset=utf-8" });
    res.end("Invalid request.");
  }
});

server.on("upgrade", (req, socket, head) => {
  const transport = upstream.protocol === "https:" ? httpsRequest : httpRequest;
  const headers = { ...req.headers, host: upstream.host, "x-forwarded-host": req.headers.host || "", "x-forwarded-proto":"https" };
  delete headers.origin;
  const target = new URL(req.url || "/", upstream);
  const outgoing = transport(target, { method:"GET", headers });
  outgoing.on("upgrade", (response, upstreamSocket, upstreamHead) => {
    const lines = ["HTTP/1.1 " + response.statusCode + " " + response.statusMessage, ...Object.entries(response.headers).flatMap(([key, value]) => (Array.isArray(value) ? value : [value]).map(v => key + ": " + v)), "", ""];
    socket.write(lines.join("\r\n"));
    if (upstreamHead?.length) socket.write(upstreamHead);
    if (head?.length) upstreamSocket.write(head);
    socket.pipe(upstreamSocket).pipe(socket);
  });
  outgoing.on("response", response => {
    socket.write("HTTP/1.1 " + response.statusCode + " " + response.statusMessage + "\r\n\r\n");
    response.pipe(socket);
  });
  outgoing.on("error", () => socket.destroy());
  outgoing.end();
});

const port = Number(process.env.PORT || 10000);
server.listen(port, "0.0.0.0", () => console.info("Barkalmo ecosystem edge listening", { port, upstream: upstream.origin }));
