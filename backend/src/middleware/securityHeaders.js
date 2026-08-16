import { env } from "../config/env.js";

// Baseline response headers. Hand-rolled rather than pulling in helmet:
// this service returns JSON and file downloads only — it never serves HTML —
// so the useful subset is small and explicit, and it keeps the production
// dependency tree flat. (The *frontend's* headers are a separate concern and
// are set by the host; see frontend/vercel.json.)
export function securityHeaders(req, res, next) {
  // Stop browsers second-guessing declared content types. Matters most on
  // the document-download route, where the bytes come from user-influenced
  // content and must never be sniffed into something executable.
  res.setHeader("X-Content-Type-Options", "nosniff");

  // Nothing here is meant to be framed.
  res.setHeader("X-Frame-Options", "DENY");

  // Reset tokens and job ids travel in URLs; don't leak them to third
  // parties through the Referer header.
  res.setHeader("Referrer-Policy", "no-referrer");

  res.setHeader("X-Permitted-Cross-Domain-Policies", "none");

  // An API that never returns HTML should not be allowed to load or execute
  // anything at all if a response is ever rendered as a document.
  res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; sandbox");

  if (env.isProduction) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  // Don't advertise the framework.
  res.removeHeader("X-Powered-By");

  next();
}
