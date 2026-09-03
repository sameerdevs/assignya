const TOKEN_KEY = "draft_assistant_token";

// In local dev this is empty and Vite's proxy (see vite.config.js) forwards
// /api and /files to the backend. In production (Netlify frontend + Render
// backend, different origins) this points at the deployed API.
const API_BASE = import.meta.env.VITE_API_URL || "";

// Fired when an auth page mounts, purely for its side effect on the server.
//
// The API sleeps after ~15 minutes of no traffic (Render free tier), and the
// request that wakes it pays ~25s while it boots. Today that cost lands on
// the submit, so the person sits in front of a frozen button. Waking the
// server when the page loads instead moves the boot into the time they spend
// typing their email and password — perhaps 15-20 seconds that was
// previously doing nothing — so by the time they hit submit the server is
// usually already up.
//
// /health rather than an API route: it touches no database and needs no
// auth, so it is the cheapest thing that still forces a boot. Failures are
// swallowed on purpose — nothing on the page depends on this, and a warm-up
// that errors must never surface to the user.
let warmUpStarted = false;
export function warmUpApi() {
  if (warmUpStarted) return;
  warmUpStarted = true;
  fetch(`${API_BASE}/health`, { method: "GET", cache: "no-store" }).catch(() => {});
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

// Resolves a backend-relative path against the API origin, so links work
// when the frontend and backend are on different domains.
export function resolveFileUrl(relativeUrl) {
  if (!relativeUrl) return relativeUrl;
  return `${API_BASE}${relativeUrl}`;
}

// Saves an in-memory object as a downloaded .json file — used for the
// "Download My Data" export, which (unlike downloadFile above) has no
// server-side file to fetch by URL; the JSON itself IS the payload, already
// in hand from the API response.
export function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(blobUrl);
}

// Fetches a rendered document and saves it.
//
// Two reasons this can't be a plain <a download>. First, the `download`
// attribute is ignored cross-origin (frontend and backend are on separate
// domains), so a PDF would open inline instead of saving. Second — and now
// the binding constraint — documents are served from an authenticated,
// ownership-checked route rather than a public static path, so the request
// has to carry the Bearer token, which a browser navigation can't do.
//
// Takes a job id rather than a URL: the route is derived here so a stale
// output_file_url from an older record can't point the download anywhere
// unexpected.
export async function downloadFile(jobId, filename) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (SITE_LOCK_PASSWORD) headers["X-Pre-Launch-Password"] = SITE_LOCK_PASSWORD;

  const res = await fetch(`${API_BASE}/api/export/${jobId}/download`, { headers });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error || `Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(blobUrl);
}

// Same shared password that unlocks SiteLock — sent on every API call so
// the backend's pre-launch gate (see backend/src/middleware/preLaunchGate.js)
// doesn't 401 the app's own requests. A separate header from Authorization,
// which is already used for the real per-user "Bearer <jwt>" auth below.
const SITE_LOCK_PASSWORD = import.meta.env.VITE_SITE_LOCK_PASSWORD;

async function request(path, { method = "GET", body, isForm = false } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (SITE_LOCK_PASSWORD) headers["X-Pre-Launch-Password"] = SITE_LOCK_PASSWORD;
  if (!isForm && body !== undefined) headers["Content-Type"] = "application/json";

  const res = await fetch(`${API_BASE}/api${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });

  const contentType = res.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await res.json() : null;

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    // Carried alongside the message so callers can branch on the specific
    // failure (e.g. EMAIL_NOT_VERIFIED) instead of string-matching copy.
    err.status = res.status;
    if (data?.code) err.code = data.code;
    throw err;
  }
  return data;
}

export const api = {
  signup: (payload) => request("/auth/signup", { method: "POST", body: payload }),
  login: (payload) => request("/auth/login", { method: "POST", body: payload }),
  googleAuth: (payload) => request("/auth/google", { method: "POST", body: payload }),
  requestPasswordReset: (email) => request("/auth/forgot-password", { method: "POST", body: { email } }),
  resetPassword: (payload) => request("/auth/reset-password", { method: "POST", body: payload }),
  verifyEmail: (payload) => request("/auth/verify-email", { method: "POST", body: payload }),
  resendVerification: () => request("/auth/resend-verification", { method: "POST" }),

  me: () => request("/account/me"),
  updateMe: (payload) => request("/account/me", { method: "PUT", body: payload }),
  updatePreferences: (payload) => request("/account/preferences", { method: "PUT", body: payload }),
  updatePassword: (payload) => request("/account/password", { method: "PUT", body: payload }),
  exportAccountData: () => request("/account/export"),
  getUsage: () => request("/account/usage"),
  getPlans: () => request("/account/plans"),
  getReferrals: () => request("/account/referrals"),
  // Downgrading to Free is the only direct plan change (nothing to pay for)
  // — switching to a paid tier goes through checkoutPlan below instead.
  setFreePlan: () => request("/account/plan", { method: "PUT", body: { planId: "free" } }),
  // Returns either { pending: true } (already subscribed — Stripe applied
  // the change in place, no redirect needed) or { checkoutUrl } to send the
  // browser to Stripe Checkout. See routes/account.js's POST /checkout.
  // returnTo is which page Stripe should bounce back to on success/cancel —
  // "/account" or "/plans" (both have the plan-picker UI).
  checkoutPlan: (planId, returnTo = "/account") =>
    request("/account/checkout", { method: "POST", body: { type: "plan", planId, returnTo } }),
  checkoutWords: (quantity, returnTo = "/account") =>
    request("/account/checkout", { method: "POST", body: { type: "words", quantity, returnTo } }),
  openBillingPortal: () => request("/account/portal", { method: "POST" }),
  deleteAccount: (password) => request("/account/me", { method: "DELETE", body: { password } }),
  getStyleProfile: () => request("/account/style-profile"),
  updateStyleProfile: (extractedAttributes) =>
    request("/account/style-profile", { method: "PUT", body: { extractedAttributes } }),
  reExtractStyleProfile: (rawParagraph) =>
    request("/account/style-profile/re-extract", { method: "POST", body: { rawParagraph } }),

  listJobs: () => request("/jobs"),
  getJob: (id) => request(`/jobs/${id}`),
  getOutlineOptions: (payload) => request("/jobs/outline-options", { method: "POST", body: payload }),
  createJob: (payload) => request("/jobs", { method: "POST", body: payload }),
  regenerateJob: (id, payload) => request(`/jobs/${id}/regenerate`, { method: "POST", body: payload }),
  deleteJob: (id) => request(`/jobs/${id}`, { method: "DELETE" }),

  updateDraft: (id, draftContent) =>
    request(`/jobs/${id}/draft`, { method: "PATCH", body: { draftContent } }),
  regenerateSection: (id, payload) =>
    request(`/jobs/${id}/regenerate-section`, { method: "POST", body: payload }),

  exportJob: (id, { format } = {}) => request(`/export/${id}`, { method: "POST", body: { format } }),
  // Kicks off the async humanize job (see workers/humanizeWorker.js) —
  // returns immediately with the job now in "humanizing" status; the
  // caller navigates to the status page and polls getJob() for progress.
  startHumanize: (id) => request(`/export/${id}/humanize`, { method: "POST" }),

  getTokenUsage: () => request("/admin/token-usage"),

  subscribeNewsletter: (email) => request("/newsletter/subscribe", { method: "POST", body: { email } }),
};
