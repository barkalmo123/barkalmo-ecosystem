export async function runHealthChecks(checks, { timeoutMs = 3000, now = () => new Date() } = {}) {
  if (!Array.isArray(checks)) throw new TypeError("checks must be an array.");
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000) {
    throw new TypeError("timeoutMs must be between 1 and 60000.");
  }

  const startedAt = now();
  const results = await Promise.all(checks.map(async check => {
    if (!check || typeof check.name !== "string" || !check.name ||
        typeof check.run !== "function") {
      return { name: check?.name ?? "invalid-check", status: "unhealthy", error: "Invalid health check definition." };
    }

    let timer;
    try {
      const result = await Promise.race([
        Promise.resolve().then(() => check.run()),
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error("Health check timed out.")), timeoutMs);
        })
      ]);
      return { name: check.name, status: result === false ? "unhealthy" : "healthy" };
    } catch (error) {
      return {
        name: check.name,
        status: "unhealthy",
        error: String(error?.message ?? error).slice(0, 300)
      };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }));

  return {
    status: results.every(result => result.status === "healthy") ? "healthy" : "degraded",
    checkedAt: now().toISOString(),
    durationMs: Math.max(0, now().getTime() - startedAt.getTime()),
    checks: results
  };
}
