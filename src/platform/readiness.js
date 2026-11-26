/** Build a minimal, non-sensitive readiness report for the platform host. */
export function buildPlatformReadiness({ databaseReady = false, dispatcherCoverage } = {}) {
  const database = databaseReady === true;
  const gateway = Boolean(dispatcherCoverage && dispatcherCoverage.complete === true);
  const totalRoutes = Number.isSafeInteger(dispatcherCoverage?.totalRoutes) ? dispatcherCoverage.totalRoutes : 0;
  const configuredRoutes = Number.isSafeInteger(dispatcherCoverage?.configuredRoutes) ? dispatcherCoverage.configuredRoutes : 0;
  const ready = database && gateway;
  return Object.freeze({
    status: ready ? "ready" : "not_ready",
    ready,
    checks: Object.freeze({ database: database ? "ready" : "unavailable", gateway: gateway ? "complete" : "incomplete" }),
    routes: Object.freeze({ total: totalRoutes, configured: configuredRoutes, missing: Math.max(0, totalRoutes - configuredRoutes) })
  });
}
