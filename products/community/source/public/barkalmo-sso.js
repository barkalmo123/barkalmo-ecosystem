(() => {
  const button = document.getElementById("barkalmo-sso");
  const message = document.getElementById("amsg");
  const apiBase = (document.querySelector('meta[name="api-base-url"]')?.content || "").trim()
    || "https://barkalmo-ecosystem-api.onrender.com";
  const api = path => new URL(path, apiBase.endsWith("/") ? apiBase : apiBase + "/").href;
  const show = (value, ok = false) => {
    if (!message) return;
    message.textContent = value;
    message.classList.toggle("ok", ok);
  };
  function centralAccessToken() {
    try {
      const raw = sessionStorage.getItem("barkalmo-auth-session");
      if (!raw) return null;
      const session = JSON.parse(raw);
      const token = session?.access_token || session?.currentSession?.access_token;
      return typeof token === "string" && token.length > 20 ? token : null;
    } catch { return null; }
  }
  async function request(path, token, options = {}) {
    const response = await fetch(api(path), {
      ...options,
      headers: {
        authorization: "Bearer " + token,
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
    return payload.data || {};
  }
  async function finish() {
    const token = centralAccessToken();
    if (!token) {
      show("Sign in through Barkalmo Account Centre first, then return to Community.");
      return;
    }
    show("Verifying your central Barkalmo account…");
    try {
      let profile;
      try {
        profile = await request("/api/community/me", token);
      } catch (error) {
        if (error.status !== 409) throw error;
        const identifier = prompt("Enter the username or email of your existing Community profile:");
        if (!identifier) { show("Account linking cancelled. Your existing profile was not changed."); return; }
        const password = prompt("Enter your existing Community password to verify ownership:");
        if (!password) { show("Account linking cancelled. Your existing profile was not changed."); return; }
        await request("/api/community/link", token, {
          method: "POST",
          body: JSON.stringify({ identifier: identifier.trim(), password })
        });
        profile = await request("/api/community/me", token);
      }
      localStorage.setItem("bk_me_profile", JSON.stringify(profile));
      show("Barkalmo account verified. Loading Community…", true);
      const url = new URL(location.href);
      url.searchParams.delete("code");
      url.searchParams.delete("state");
      url.searchParams.delete("sso_error");
      history.replaceState(null, "", url.pathname + url.search + url.hash);
      if (location.pathname.endsWith("/auth/barkalmo/callback")) {
        const base = new URL("../../", location.href);
        location.replace(base.href);
      } else {
        location.reload();
      }
    } catch (error) {
      show(error.message || "Community sign-in failed. Please try again.");
    }
  }
  button?.addEventListener("click", () => {
    const accountCentre = document.querySelector('meta[name="barkalmo-account-centre"]')?.content || "/digital/account.html";
    const returnTo = location.pathname + location.search + location.hash;
    const url = new URL(accountCentre, location.origin);
    url.searchParams.set("returnTo", returnTo);
    location.assign(url.href);
  });
  if (location.pathname.endsWith("/auth/barkalmo/callback") || button) {
    finish();
  }
})();