(() => {
  const button = document.getElementById("barkalmo-sso");
  const message = document.getElementById("amsg");
  const accountCentre = document.querySelector('meta[name="barkalmo-account-centre"]')?.content || "/digital/account.html";
  const sessionKey = "barkalmo-auth-session";

  function storedSession() {
    try {
      const value = JSON.parse(sessionStorage.getItem(sessionKey) || "null");
      return value?.currentSession || value?.session || value?.data?.session || value;
    } catch {
      return null;
    }
  }

  // The Account Centre and Community Hub share the same origin. Restore the
  // verified Supabase session created by Account Centre so the Community UI
  // and its central API adapter use the same access token.
  if (!window.barkalmoAuth) {
    window.barkalmoAuth = Object.freeze({
      isConfigured: true,
      async getAccessToken() {
        const session = storedSession();
        return typeof session?.access_token === "string" ? session.access_token : null;
      },
      async signOut() {
        try { sessionStorage.removeItem(sessionKey); } catch {}
        return { error: null };
      }
    });
  }

  const show = (value, ok = false) => {
    if (!message) return;
    message.textContent = value;
    message.classList.toggle("ok", ok);
  };

  async function request(path, token, options = {}) {
    const apiBase = window.barkalmoApiBase || location.origin;
    const response = await fetch(new URL(path, apiBase).href, {
      ...options,
      headers: {
        authorization: "Bearer " + token,
        accept: "application/json",
        ...(options.body ? { "content-type": "application/json" } : {}),
        ...(options.headers || {})
      },
      cache: "no-store"
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(payload?.error?.message || "Community sign-in could not be completed.");
      error.status = response.status;
      error.code = payload?.error?.code;
      throw error;
    }
    return payload?.data ?? payload;
  }

  async function finish() {
    const auth = window.barkalmoAuth;
    if (!auth?.isConfigured || typeof auth.getAccessToken !== "function") {
      show("Central sign-in is not configured on this page. Please contact the Barkalmo administrator.");
      return;
    }
    const token = await auth.getAccessToken();
    if (!token) {
      show("Please sign in through the Barkalmo Account Centre, then return to Community.");
      return;
    }
    show("Verifying your central Barkalmo account…");
    try {
      let profile;
      try {
        profile = await request("/api/community/me", token);
      } catch (error) {
        if (error.status !== 409 || error.code !== "COMMUNITY_PROFILE_LINK_REQUIRED") throw error;
        const identifier = prompt("Enter the username or email of your existing Community profile:");
        if (!identifier?.trim()) {
          show("Account linking cancelled. Your existing Community profile was not changed.");
          return;
        }
        const password = prompt("Enter your existing Community password to verify ownership:");
        if (!password) {
          show("Account linking cancelled. Your existing Community profile was not changed.");
          return;
        }
        await request("/api/community/link", token, {
          method: "POST",
          body: JSON.stringify({ identifier: identifier.trim(), password })
        });
        profile = await request("/api/community/me", token);
      }
      if (typeof window.startBarkalmoCommunity !== "function") {
        throw new Error("The Community workspace did not finish loading. Refresh and try again.");
      }
      show("Barkalmo account verified. Opening Community…", true);
      await window.startBarkalmoCommunity(token, profile);
    } catch (error) {
      show(error.message || "Community sign-in failed. Please try again.");
    }
  }

  button?.addEventListener("click", () => {
    const url = new URL(accountCentre, location.href);
    url.searchParams.set("returnTo", location.pathname + location.search + location.hash);
    location.assign(url.href);
  });

  if (document.readyState === "complete") void finish();
  else window.addEventListener("load", () => { void finish(); }, { once: true });
})();