import { useEffect, useState } from "react";

/**
 * True once `active` has been true for `delayMs` without finishing.
 *
 * Exists because the API runs on Render's free tier, which spins the service
 * down after ~15 minutes of no traffic. The next request pays a cold start:
 * measured at ~25s, against ~1.7s once warm. A sign-in that sits there for
 * half a minute reads as "my password is wrong" or "this site is broken",
 * and the natural response — hammering the button or re-typing the details —
 * makes it worse.
 *
 * The delay matters: showing the notice immediately would put a scary
 * "this is slow" message in front of every normal 1.7s sign-in. It should
 * only appear once the request is genuinely running long.
 */
export function useSlowRequestNotice(active, delayMs = 4000) {
  const [isSlow, setIsSlow] = useState(false);

  useEffect(() => {
    if (!active) {
      setIsSlow(false);
      return;
    }
    const timer = setTimeout(() => setIsSlow(true), delayMs);
    return () => clearTimeout(timer);
  }, [active, delayMs]);

  return isSlow;
}
