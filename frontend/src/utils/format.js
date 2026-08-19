// Shared by the Review page's export buttons and the Dashboard's download
// button, which both save the file through an authenticated fetch now that
// documents are no longer served from a public static path.
export function exportFilename(job, format = null) {
  const resolved = format || job.output_format || "docx";
  return `${(job.title || "draft").replace(/[^\w-]+/g, "_")}.${resolved}`;
}

export function timeAgo(dateString) {
  if (!dateString) return "";
  const diffMs = Date.now() - new Date(dateString).getTime();
  const diffMin = Math.round(diffMs / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  return `${diffDay}d ago`;
}

export function briefSnippet(text, maxLen = 90) {
  if (!text) return "Untitled project";
  const trimmed = text.trim().replace(/\s+/g, " ");
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen)}...` : trimmed;
}

// Translates a raw generation error (LLM provider error text, JSON-parse
// failure messages, etc.) into something a student can actually act on.
// Pattern-matched against the handful of failure modes generate.js /
// llmClient.js actually throw — falls back to a generic-but-still-actionable
// message for anything unrecognized, so this never surfaces raw internals.
export function friendlyGenerationError(rawMessage) {
  const msg = (rawMessage || "").toLowerCase();

  // Checked first, and deliberately not offering Retry: this is the one
  // failure here that retrying can never clear. The generic fallback at the
  // bottom would tell the user to click Retry forever.
  if (msg.includes("confirm your email")) {
    return {
      title: "Please confirm your email address before generating drafts.",
      suggestion:
        "Check your inbox for the confirmation link. You can send a new one from the banner at the top of the page.",
    };
  }

  // Word-quota rejection (backend/src/routes/generation.js's quotaError,
  // returned as a 402 whenever a requested draft length needs more words
  // than the account has left this month — the most common way to hit this
  // is picking a large exact word count rather than one of the smaller
  // page-count presets). The backend's message is already specific and
  // actionable, so it's passed through as-is instead of being replaced —
  // rewording it would only throw away the exact numbers it already gives.
  if (msg.includes("words left this month")) {
    return {
      title: rawMessage,
      suggestion: "",
    };
  }
  if (msg.includes("overloaded") || msg.includes("high demand") || msg.includes("503") || msg.includes("unavailable")) {
    return {
      title: "Our AI provider was temporarily overloaded while writing this draft.",
      suggestion: "Wait a minute or two, then click Retry. This almost always succeeds on the next attempt.",
    };
  }
  if (msg.includes("rate limit") || msg.includes("429")) {
    return {
      title: "We've hit a temporary usage limit with our AI provider.",
      suggestion: "Wait a few minutes, then click Retry.",
    };
  }
  // Our own per-account draft-start limiter (backend/src/middleware/
  // rateLimit.js's generationLimiter) — distinct from the provider-side
  // rate limit above. Retrying immediately won't help here, unlike most
  // other cases in this function, so the copy has to say so rather than
  // reflexively telling them to click Retry.
  if (msg.includes("started a lot of drafts")) {
    return {
      title: "You've started several drafts in a short time.",
      suggestion:
        "This is a per-account limit to keep generation running smoothly for everyone. Wait a while before starting another, retrying right away won't help.",
    };
  }
  if (msg.includes("api_key") || msg.includes("api key")) {
    return {
      title: "Assignya isn't fully configured to generate drafts right now.",
      suggestion: "This isn't something retrying will fix. Please contact support.",
    };
  }
  if (msg.includes("json") || msg.includes("parseable")) {
    return {
      title: "Assignya had trouble structuring this draft correctly.",
      suggestion:
        "Click Retry. This usually succeeds on the next attempt. If it keeps failing, try shortening your task description or making it more specific, since very long or unusual briefs make this more likely.",
    };
  }
  if (msg.includes("timed out") || msg.includes("timeout")) {
    return {
      title: "This draft took longer than expected to generate.",
      suggestion:
        "This can happen with longer or more complex assignments. Click Retry, it usually goes through on the next attempt.",
    };
  }
  return {
    title: "Something interrupted the generation process.",
    suggestion: "Click Retry. If it keeps failing, try shortening or clarifying your task description and generating again.",
  };
}

// A one-line summary for a task description: strips assignment/question
// numbering noise ("1.1", "Task 1:") that reads fine in a form but is
// meaningless as a list subtitle, then truncates on a word boundary instead
// of mid-word.
export function taskSummary(text, maxLen = 90) {
  if (!text) return "Untitled project";
  let cleaned = text.trim().replace(/\s+/g, " ");
  cleaned = cleaned.replace(/^[\d.]+\s*/, "");
  cleaned = cleaned.replace(/^(task|assignment|question)\s*\d*[:.]?\s*/i, "");
  if (cleaned.length <= maxLen) return cleaned;
  const truncated = cleaned.slice(0, maxLen);
  const lastSpace = truncated.lastIndexOf(" ");
  return `${lastSpace > 40 ? truncated.slice(0, lastSpace) : truncated}...`;
}
