const DEFAULT_ECOSYSTEM_ORIGIN = "https://barkalmo-ecosystem-api.onrender.com";

function isDigitalPath(pathname) {
  return pathname === "/digital" || pathname.startsWith("/digital/");
}

function communityAlias(requestUrl) {
  const suffix = requestUrl.pathname.slice("/community".length);
  const destination = new URL("/digital/community" + suffix, requestUrl.origin);
  if (!suffix || suffix === "/") destination.pathname = "/digital/community/";
  destination.search = requestUrl.search;
  return destination;
}

export async function handleDigitalPathRequest(request, env = {}, fetchImpl = fetch) {
  const incoming = new URL(request.url);

  // Keep the Pory homepage and every unrelated path (including /pricing) at the existing origin.
  if (incoming.pathname === "/community" || incoming.pathname.startsWith("/community/")) {
    return Response.redirect(communityAlias(incoming).toString(), 308);
  }
  if (!isDigitalPath(incoming.pathname)) return fetchImpl(request);

  const origin = new URL(env.ECOSYSTEM_ORIGIN || DEFAULT_ECOSYSTEM_ORIGIN);
  const target = new URL(incoming.pathname + incoming.search, origin);
  const upstreamRequest = new Request(target.toString(), request);
  const headers = new Headers(upstreamRequest.headers);
  headers.set("x-forwarded-host", incoming.host);
  headers.set("x-forwarded-proto", incoming.protocol.slice(0, -1));
  headers.set("x-forwarded-prefix", "/digital");

  // Return the origin response directly so 101 WebSocket upgrades remain pass-through.
  return fetchImpl(new Request(upstreamRequest, { headers, redirect: "manual" }));
}

export default {
  fetch(request, env) {
    return handleDigitalPathRequest(request, env);
  }
};
