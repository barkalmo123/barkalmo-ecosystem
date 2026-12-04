const CLIENT_ID = "code-studio";

function fail(message, statusCode = 400) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

export async function exchangeCentralSsoCode({ code, redirectUri, codeVerifier, env = process.env, fetchImpl = fetch }) {
  const secret = String(env.BARKALMO_SSO_CLIENT_SECRET__CODE_STUDIO || env.BARKALMO_SSO_CLIENT_SECRET || "");
  const allowedRedirects = String(env.BARKALMO_SSO_REDIRECTS__CODE_STUDIO || env.BARKALMO_SSO_REDIRECT_URI || "").split(",").map(value => value.trim()).filter(Boolean);
  if (secret.length < 43 || !allowedRedirects.length) throw fail("Central Barkalmo sign-in is not configured for Code Studio.", 503);
  if (typeof code !== "string" || !/^[A-Za-z0-9._~-]{32,128}$/.test(code) || typeof redirectUri !== "string" || !allowedRedirects.includes(redirectUri) || typeof codeVerifier !== "string" || !/^[A-Za-z0-9._~-]{43,128}$/.test(codeVerifier)) throw fail("The central sign-in response is invalid.");
  const rawApiUrl = String(env.BARKALMO_SSO_API_URL || "https://barkalmo-ecosystem-api.onrender.com");
  let apiUrl;
  try { apiUrl = new URL(rawApiUrl); } catch { throw fail("Central Barkalmo sign-in endpoint is invalid.", 503); }
  if (apiUrl.protocol !== "https:") throw fail("Central Barkalmo sign-in endpoint must use HTTPS.", 503);
  let response;
  try {
    response = await fetchImpl(new URL("/api/sso/exchange", apiUrl).href, {
      method: "POST", headers: { "content-type": "application/json", authorization: "Basic " + Buffer.from(CLIENT_ID + ":" + secret).toString("base64") },
      body: JSON.stringify({ code, redirectUri, codeVerifier }), signal: AbortSignal.timeout(10000)
    });
  } catch { throw fail("Central sign-in is temporarily unavailable. Please retry.", 503); }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw fail(response.status >= 500 ? "Central sign-in is temporarily unavailable. Please retry." : "The Barkalmo Account Centre could not verify this sign-in.", response.status >= 500 ? 503 : 401);
  const accountId = String(payload?.data?.accountId || "").trim();
  const email = String(payload?.data?.email || "").trim().toLowerCase();
  const displayName = String(payload?.data?.displayName || "").trim().slice(0, 100);
  if (accountId.length < 3 || accountId.length > 128 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) throw fail("The Barkalmo Account Centre returned an invalid account identity.", 401);
  return { accountId, email, displayName };
}
