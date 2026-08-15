const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Every id in this schema is a UUID, and every one of them arrives as an
// untrusted path parameter. Postgres raises `invalid input syntax for type
// uuid` on anything else, which the error handler turned into a 500 with a
// raw database message in the body — a needless internal-detail leak
// triggered by a one-character typo. Validate first, 400 cleanly.
export function isUuid(value) {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

// Express middleware form: guards a route whose :param must be a UUID.
export function requireUuidParam(param = "id") {
  return function validateUuidParam(req, res, next) {
    if (!isUuid(req.params[param])) {
      return res.status(400).json({ error: `Invalid ${param}.` });
    }
    next();
  };
}

// Rejects the JSON type-confusion cases that reach a route as `req.body.x`
// but aren't strings: arrays, objects, numbers, null. Returns the trimmed
// string, or null if the value isn't a usable string.
export function asString(value, { maxLength = null } = {}) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (maxLength != null && trimmed.length > maxLength) return null;
  return trimmed;
}
