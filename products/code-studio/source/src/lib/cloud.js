const rawApiUrl = import.meta.env.VITE_API_URL || "http://localhost:10000";
const API_BASE = /^https?:\/\//i.test(rawApiUrl) ? rawApiUrl.replace(/\/$/, "") : `https://${rawApiUrl}`;

async function request(path, { token, method = "GET", body } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;
  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new Error("Cannot reach Barkalmo Cloud. Check your connection and try again.");
  }
  const payload = response.status === 204 ? null : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload?.error || `Cloud request failed (${response.status}).`);
  return payload;
}

export const register = (email, password) =>
  request("/api/auth/register", { method: "POST", body: { email, password } });

export const login = (email, password) =>
  request("/api/auth/login", { method: "POST", body: { email, password } });

export const me = token => request("/api/me", { token });

export const listProjects = token => request("/api/projects", { token });

export const getProject = (token, id) =>
  request(`/api/projects/${encodeURIComponent(id)}`, { token });

export const saveProject = (token, id, project) =>
  request(`/api/projects/${encodeURIComponent(id)}`, {
    token,
    method: "PUT",
    body: project
  });


export const createRuntimeJob = (token, job) =>
  request("/api/runtime/jobs", { token, method: "POST", body: job });

export const getRuntimeJob = (token, jobToken) =>
  request(`/api/runtime/jobs/${encodeURIComponent(jobToken)}`, { token });
