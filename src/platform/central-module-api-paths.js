const JOB_ID = "[0-9a-f-]{36}";
export function isCentralModuleApiRoute(moduleRoute, method) {
  if (moduleRoute?.kind !== "api" || typeof moduleRoute.targetPath !== "string") return false;
  const path = moduleRoute.targetPath, verb = String(method || "").toUpperCase();
  if (verb === "GET" && (path === "/api/public/careers/vacancies" || path === "/api/jobs" || new RegExp("^/api/jobs/" + JOB_ID + "$", "i").test(path))) return true;
  if (verb === "GET" && path === "/api/lms/schools/admin") return true;
  if ([ "GET", "POST" ].includes(verb) && (path === "/api/lms/schools" || /^\/api\/lms\/schools\/[0-9a-f-]{36}$/i.test(path))) return true;
  if (["GET","POST"].includes(verb) && /^\/api\/lms\/schools\/[0-9a-f-]{36}\/(academic-years|terms|classes|subjects)$/i.test(path)) return true;
  if (["GET","POST"].includes(verb) && /^\/api\/lms\/schools\/[0-9a-f-]{36}\/fee-structures$/i.test(path)) return true;
  if (["GET","POST"].includes(verb) && /^\/api\/lms\/schools\/[0-9a-f-]{36}\/(students|staff)$/i.test(path)) return true;
  if (["GET","POST"].includes(verb) && /^\/api\/lms\/schools\/[0-9a-f-]{36}\/(students|staff)$/i.test(path)) return true;
  if ([ "GET", "POST", "PATCH", "DELETE" ].includes(verb) && /^\/api\/lms\/schools\/[0-9a-f-]{36}\/payment-methods(?:\/[0-9a-f-]{36})?$/i.test(path)) return true;
  if (verb === "PATCH" && /^\/api\/lms\/schools\/[0-9a-f-]{36}\/activation$/i.test(path)) return true;
  if (verb === "PATCH" && path === "/api/community/me") return true;
  if (verb === "POST" && path === "/api/community/messages") return true;
  if (verb === "GET" && ["/api/community/dm/conversations", "/api/community/dm/messages"].includes(path)) return true;
  if (verb === "POST" && path === "/api/community/dm/messages") return true;
  if (verb === "GET" && ["/api/community/me","/api/community/groups","/api/community/messages","/api/community/members"].includes(path)) return true;
  if (verb === "GET" && path === "/api/community/announcements") return true;
  if (verb === "POST" && path === "/api/community/announcements") return true;
  if (verb === "DELETE" && /^\/api\/community\/announcements\/[1-9][0-9]*$/.test(path)) return true;
  if (verb === "GET" && (path === "/api/community/files" || /^\/api\/community\/files\/[A-Za-z0-9_-]{1,128}$/.test(path))) return true;
  if (verb === "POST" && path === "/api/community/files") return true;
  if (verb === "DELETE" && /^\/api\/community\/files\/[A-Za-z0-9_-]{1,128}$/.test(path)) return true;
  if (verb === "POST" && path === "/api/community/link") return true;
  if (["GET","PATCH","POST"].includes(verb) && (path === "/api/careers" || path.startsWith("/api/careers/"))) return true;
  if (["GET","POST","PATCH"].includes(verb) && (path === "/api/admin/careers" || path.startsWith("/api/admin/careers/"))) return true;
  return false;
}
