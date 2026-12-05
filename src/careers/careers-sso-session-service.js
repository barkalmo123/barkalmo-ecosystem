import { Buffer } from "node:buffer";

const failure = (status, code, message) => {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
};

export function createCareersSsoSessionService({ authenticate, productSso, clientSecret } = {}) {
  if (typeof authenticate !== "function") throw new TypeError("A central identity verifier is required.");
  if (!productSso || typeof productSso.exchange !== "function") throw new TypeError("The product SSO service is required.");
  return Object.freeze({
    async exchange({ authorization, code, redirectUri, codeVerifier } = {}) {
      const match = /^Bearer\s+(\S+)$/i.exec(String(authorization || ""));
      if (!match) throw failure(401, "AUTHENTICATION_REQUIRED", "A central Barkalmo session is required.");
      const identity = await authenticate(match[1], { audience: "barkalmo-api" });
      if (!identity?.subject) throw failure(401, "AUTHENTICATION_REQUIRED", "A valid central Barkalmo session is required.");
      if (typeof clientSecret !== "string" || !clientSecret.trim()) throw failure(503, "CAREERS_SSO_NOT_CONFIGURED", "Careers sign-in is not configured yet.");
      const safeCode = typeof code === "string" ? code.trim() : "";
      const safeRedirect = typeof redirectUri === "string" ? redirectUri.trim() : "";
      const safeVerifier = typeof codeVerifier === "string" ? codeVerifier.trim() : "";
      if (!safeCode || !safeRedirect || !safeVerifier) throw failure(400, "CAREERS_SSO_REQUEST_INVALID", "The Careers sign-in callback is incomplete.");
      const basic = "Basic " + Buffer.from("careers:" + clientSecret, "utf8").toString("base64");
      const exchanged = await productSso.exchange({
        authorization: basic,
        code: safeCode,
        redirectUri: safeRedirect,
        codeVerifier: safeVerifier
      });
      if (!exchanged?.accountId || String(exchanged.accountId) !== String(identity.subject)) {
        throw failure(403, "CAREERS_SSO_ACCOUNT_MISMATCH", "The sign-in code does not belong to the active Barkalmo account.");
      }
      return Object.freeze({ ok: true });
    }
  });
}
