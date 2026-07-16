const TOKEN_KEY = "draft_assistant_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(path, { method = "GET", body, isForm = false } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!isForm && body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });

  const contentType = res.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await res.json() : null;

  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  signup: (payload) => request("/auth/signup", { method: "POST", body: payload }),
  login: (payload) => request("/auth/login", { method: "POST", body: payload }),

  me: () => request("/account/me"),
  getStyleProfile: () => request("/account/style-profile"),
  updateStyleProfile: (extractedAttributes) =>
    request("/account/style-profile", { method: "PUT", body: { extractedAttributes } }),
  reExtractStyleProfile: (rawParagraph) =>
    request("/account/style-profile/re-extract", { method: "POST", body: { rawParagraph } }),

  listJobs: () => request("/jobs"),
  getJob: (id) => request(`/jobs/${id}`),
  createJob: (formData) => request("/jobs", { method: "POST", body: formData, isForm: true }),
  regenerateJob: (id, payload) => request(`/jobs/${id}/regenerate`, { method: "POST", body: payload }),

  updateDraft: (id, draftContent) =>
    request(`/jobs/${id}/draft`, { method: "PATCH", body: { draftContent } }),
  regenerateSection: (id, payload) =>
    request(`/jobs/${id}/regenerate-section`, { method: "POST", body: payload }),

  exportJob: (id) => request(`/export/${id}`, { method: "POST" }),
};
