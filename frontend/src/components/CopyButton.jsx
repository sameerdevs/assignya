import { useState } from "react";

// No clipboard pattern existed anywhere in this frontend before — this is
// the reusable one, first used by ReferralPanel's referral link.
export default function CopyButton({ text, className = "btn btn-secondary" }) {
  const [copied, setCopied] = useState(false);

  const handleClick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard permission denied or unavailable — silently no-op rather
      // than surface an error banner for a low-stakes convenience action.
    }
  };

  return (
    <button type="button" className={className} onClick={handleClick}>
      {copied ? "Copied!" : "Copy"}
    </button>
  );
}
