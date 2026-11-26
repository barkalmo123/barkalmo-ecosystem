import net from "node:net";
import tls from "node:tls";
import os from "node:os";
import crypto from "node:crypto";

/**
 * Outgoing email. Transports:
 *   smtp     any SMTP provider (Brevo, Mailgun, SES, Gmail app password, your own server...)
 *   resend   Resend HTTP API (use this if your host blocks outbound SMTP ports)
 *   console  development only: prints the message instead of sending it (never allowed in production)
 *   memory   tests: keeps messages in `outbox`
 * Messages are plain objects { to, subject, text, html }.
 */
export class MailError extends Error { constructor(message) { super(message); this.name = "MailError"; } }

const ADDR_RE = /^[^\s@<>()",;:\\]{1,64}@[^\s@<>()",;:\\]{1,190}\.[^\s@<>()",;:\\]{2,}$/;
const noCrlf = (v, label) => { if (/[\r\n]/.test(String(v))) throw new MailError(`${label} must not contain line breaks`); return String(v); };

export function parseAddress(value) {
  const s = noCrlf(value, "address").trim();
  const m = /^(.*)<([^<>]+)>$/.exec(s);
  const address = (m ? m[2] : s).trim();
  if (!ADDR_RE.test(address)) throw new MailError(`Invalid email address: ${address}`);
  return { address, name: m ? m[1].trim().replace(/^"|"$/g, "") : "" };
}

const encodeWord = text => (/^[\x20-\x7e]*$/.test(text) ? text : `=?UTF-8?B?${Buffer.from(text, "utf8").toString("base64")}?=`);
const b64Lines = text => (Buffer.from(text, "utf8").toString("base64").match(/.{1,76}/g) || [""]).join("\r\n");

/** Build an RFC 5322 multipart/alternative message (base64 bodies: no line-length or dot-stuffing surprises). */
export function buildMessage({ from, to, subject, text, html }) {
  const f = parseAddress(from), t = parseAddress(to);
  const boundary = "bdb_" + crypto.randomBytes(12).toString("hex");
  const domain = f.address.split("@")[1];
  const fromHeader = f.name ? `${encodeWord(f.name)} <${f.address}>` : f.address;
  const headers = [
    `From: ${fromHeader}`, `To: ${t.address}`, `Subject: ${encodeWord(noCrlf(subject, "subject"))}`,
    `Date: ${new Date().toUTCString().replace("GMT", "+0000")}`, `Message-ID: <${crypto.randomBytes(12).toString("hex")}@${domain}>`,
    "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${boundary}"`, "Auto-Submitted: auto-generated"
  ];
  const part = (type, body) => [`--${boundary}`, `Content-Type: ${type}; charset=UTF-8`, "Content-Transfer-Encoding: base64", "", b64Lines(body)].join("\r\n");
  return { from: f.address, to: t.address, data: headers.join("\r\n") + "\r\n\r\n" + part("text/plain", text) + "\r\n" + part("text/html", html ?? text) + `\r\n--${boundary}--\r\n` };
}

// ------------------------------------------------------------------ SMTP
const isLoopback = h => ["localhost", "127.0.0.1", "::1"].includes(h);

function replyReader(socket, timeoutMs) {
  let buf = "", waiting = null, failure = null;
  const queue = [];
  const flush = () => {
    for (;;) {
      const lines = buf.split("\r\n");
      let end = -1;
      for (let i = 0; i < lines.length - 1; i++) if (/^\d{3}( |$)/.test(lines[i])) { end = i; break; }
      if (end < 0) return;
      const reply = lines.slice(0, end + 1);
      buf = lines.slice(end + 1).join("\r\n");
      const r = { code: Number(reply[0].slice(0, 3)), lines: reply.map(l => l.slice(4)), text: reply.map(l => l.slice(4)).join(" ") };
      if (waiting) { const w = waiting; waiting = null; clearTimeout(w.timer); w.resolve(r); } else queue.push(r);
    }
  };
  const onData = d => { buf += d.toString("utf8"); flush(); };
  const onFail = e => { failure = e; if (waiting) { const w = waiting; waiting = null; clearTimeout(w.timer); w.reject(e); } };
  socket.on("data", onData); socket.on("error", onFail); socket.on("close", () => onFail(new MailError("SMTP connection closed unexpectedly")));
  return {
    read: () => new Promise((resolve, reject) => {
      if (queue.length) return resolve(queue.shift());
      if (failure) return reject(failure);
      const timer = setTimeout(() => { waiting = null; reject(new MailError("SMTP timeout waiting for the server")); socket.destroy(); }, timeoutMs);
      waiting = { resolve, reject, timer };
    }),
    detach: () => { socket.off("data", onData); }
  };
}

async function smtpSend(cfg, msg) {
  // msg === null  => probe only: connect, negotiate TLS and authenticate, then QUIT without sending anything
  const { host, port, user, pass, secure = false, starttls = true, tlsOptions = {}, timeoutMs = 15000 } = cfg;
  if (!host) throw new MailError("SMTP_HOST is not configured");
  let socket = await new Promise((resolve, reject) => {
    const s = secure ? tls.connect({ host, port, servername: host, ...tlsOptions }, () => resolve(s)) : net.connect({ host, port }, () => resolve(s));
    s.setTimeout(timeoutMs, () => { s.destroy(); reject(new MailError("SMTP connection timed out")); });
    s.once("error", e => reject(new MailError(`SMTP connection failed: ${e.message}`)));
  });
  socket.setTimeout(0);
  let reader = replyReader(socket, timeoutMs);
  const send = line => socket.write(line + "\r\n");
  const expect = async (codes, line) => {
    if (line !== undefined) send(line);
    const r = await reader.read();
    if (!codes.includes(r.code)) throw new MailError(`SMTP ${r.code} ${r.text}`.slice(0, 300));
    return r;
  };
  try {
    await expect([220]);
    const helo = `EHLO ${os.hostname().replace(/[^a-zA-Z0-9.-]/g, "") || "barkalmo-db"}`;
    let caps = (await expect([250], helo)).lines.map(l => l.toUpperCase());
    let secureChannel = secure;
    if (!secure && starttls && caps.some(c => c.startsWith("STARTTLS"))) {
      await expect([220], "STARTTLS");
      reader.detach();
      socket = tls.connect({ socket, servername: host, ...tlsOptions });
      await new Promise((resolve, reject) => { socket.once("secureConnect", resolve); socket.once("error", e => reject(new MailError(`SMTP TLS upgrade failed: ${e.message}`))); });
      reader = replyReader(socket, timeoutMs);
      caps = (await expect([250], helo)).lines.map(l => l.toUpperCase());
      secureChannel = true;
    }
    if (user) {
      if (!secureChannel && !isLoopback(host)) throw new MailError("Refusing to send SMTP credentials without TLS (use port 465 with SMTP_SECURE=true, or a server that supports STARTTLS)");
      const auth = caps.find(c => c.startsWith("AUTH")) || "";
      if (/\bPLAIN\b/.test(auth)) await expect([235], "AUTH PLAIN " + Buffer.from(`\0${user}\0${pass}`).toString("base64"));
      else if (/\bLOGIN\b/.test(auth)) { await expect([334], "AUTH LOGIN"); await expect([334], Buffer.from(user).toString("base64")); await expect([235], Buffer.from(pass).toString("base64")); }
      else throw new MailError("SMTP server does not offer AUTH PLAIN or LOGIN");
    }
    if (msg) {
      await expect([250], `MAIL FROM:<${msg.from}>`);
      await expect([250, 251], `RCPT TO:<${msg.to}>`);
      await expect([354], "DATA");
      const body = msg.data.replace(/\r?\n/g, "\r\n").split("\r\n").map(l => (l.startsWith(".") ? "." + l : l)).join("\r\n");
      socket.write(body + "\r\n.\r\n");
      await expect([250]);
    }
    try { send("QUIT"); } catch { /* ignore */ }
    return { tls: secureChannel, authenticated: !!user };
  } finally { socket.destroy(); }
}

/** Connects, negotiates TLS and logs in (when credentials are configured) without sending any email. */
export const smtpProbe = cfg => smtpSend({ ...cfg }, null);

// ------------------------------------------------------------------ factory
export function createMailer(cfg = {}, { log = () => {} } = {}) {
  const transport = cfg.transport || "console";
  const from = cfg.from || "Barkalmo DB <no-reply@localhost.localdomain>";
  const outbox = [];
  parseAddress(from);
  const api = {
    transport, from, outbox,
    async send({ to, subject, text, html }) {
      const message = { from, to, subject, text, html };
      const record = { to, subject, text, html, at: new Date().toISOString() };
      if (transport === "memory") { outbox.push(record); return { delivered: true, transport }; }
      if (transport === "console") {
        outbox.push(record);
        if (!cfg.production) log(`\n[mail:console] To: ${to}\n  Subject: ${subject}\n  ${String(text).split("\n").join("\n  ")}\n`);
        return { delivered: false, transport };
      }
      if (transport === "smtp") { await smtpSend({ ...cfg.smtp }, buildMessage(message)); return { delivered: true, transport }; }
      if (transport === "resend") {
        const { apiKey, apiUrl = "https://api.resend.com" } = cfg.resend ?? {};
        if (!apiKey) throw new MailError("RESEND_API_KEY is not configured");
        const t = parseAddress(to); const f = parseAddress(from);
        const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), 15000);
        try {
          const res = await fetch(`${apiUrl.replace(/\/+$/, "")}/emails`, {
            method: "POST", signal: ctrl.signal, headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({ from: f.name ? `${f.name} <${f.address}>` : f.address, to: [t.address], subject: noCrlf(subject, "subject"), text, html })
          });
          if (!res.ok) throw new MailError(`Resend API ${res.status}: ${(await res.text()).slice(0, 200)}`);
          return { delivered: true, transport };
        } catch (e) { throw e instanceof MailError ? e : new MailError(`Resend request failed: ${e.message}`); }
        finally { clearTimeout(timer); }
      }
      throw new MailError(`Unknown MAIL_TRANSPORT: ${transport}`);
    }
  };
  return api;
}
