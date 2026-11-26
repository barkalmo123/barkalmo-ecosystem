import fs from "node:fs";

/** Memory limit of the container (cgroup v2 then v1), in bytes, or null when unlimited/unknown. */
export function containerMemoryLimit() {
  for (const file of ["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"]) {
    try {
      const raw = fs.readFileSync(file, "utf8").trim();
      if (raw === "max") continue;
      const n = Number(raw);
      if (Number.isFinite(n) && n > 0 && n < 2 ** 50) return n;
    } catch { /* file not present */ }
  }
  return null;
}
