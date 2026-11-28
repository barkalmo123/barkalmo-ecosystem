const stringify = value => {
  if (typeof value === "string") return value;
  if (typeof value === "undefined") return "undefined";
  try { return JSON.stringify(value, (_key, item) => typeof item === "bigint" ? item.toString() + "n" : item); }
  catch { return String(value); }
};
const send = (type, args) => self.postMessage({ type, value: args.map(stringify).join(" ") });
for (const key of ["log", "info", "debug", "table"]) console[key] = (...args) => send("stdout", args);
for (const key of ["warn", "error"]) console[key] = (...args) => send("stderr", args);
self.onmessage = async ({ data }) => {
  try {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const execute = new AsyncFunction(data.source);
    const result = await execute();
    if (result !== undefined) send("stdout", [result]);
    self.postMessage({ type: "done" });
  } catch (error) {
    send("stderr", [error && error.stack ? error.stack : error]);
    self.postMessage({ type: "failed" });
  }
};
self.onunhandledrejection = event => {
  send("stderr", [event.reason && event.reason.stack ? event.reason.stack : event.reason]);
};
