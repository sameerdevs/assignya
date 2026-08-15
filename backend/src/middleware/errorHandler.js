import crypto from "node:crypto";

// 4xx messages are written for the user and are safe to return verbatim.
// 5xx messages are not: they're whatever the failing library said, which in
// practice means Postgres syntax errors, connection strings, and provider
// SDK errors that can echo back request internals. The previous version
// returned `err.message` for every status, so any unhandled crash leaked
// implementation detail to the caller.
//
// Instead, 5xx responses get a generic message plus a correlation id that's
// also written to the server log, so a user can report "error a1b2c3d4" and
// you can find the actual stack.
export function errorHandler(err, req, res, next) { // eslint-disable-line no-unused-vars
  const status = err.status || 500;

  if (status >= 500) {
    const correlationId = crypto.randomBytes(4).toString("hex");
    console.error(`[error ${correlationId}] ${req.method} ${req.originalUrl}`, err);
    return res.status(status).json({
      error: "Something went wrong on our end. Please try again.",
      correlationId,
    });
  }

  return res.status(status).json({ error: err.message || "Request failed." });
}
