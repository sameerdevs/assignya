import { useEffect, useRef, useState } from "react";
import { useTheme } from "../context/ThemeContext.jsx";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const GSI_SRC = "https://accounts.google.com/gsi/client";

// Loads Google Identity Services once per page rather than once per mount —
// Login and Signup both render this button, and a second <script> tag for the
// same library re-runs its initialisation and logs a duplicate-load warning.
let gsiPromise = null;
function loadGsi() {
  if (gsiPromise) return gsiPromise;
  gsiPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.id) return resolve();
    const script = document.createElement("script");
    script.src = GSI_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    // Reset so a later mount can retry — a failed load is usually a blocked
    // network or an ad blocker, both of which can go away on the next visit.
    script.onerror = () => {
      gsiPromise = null;
      reject(new Error("Could not load Google sign-in."));
    };
    document.head.appendChild(script);
  });
  return gsiPromise;
}

/**
 * Renders Google's own sign-in button. We deliberately don't hand-roll one:
 * Google's branding guidelines govern what a "Sign in with Google" button may
 * look like, and their rendered button also carries the accessibility and
 * localisation work for free.
 *
 * Renders nothing at all when VITE_GOOGLE_CLIENT_ID is unset, so an
 * environment without Google configured shows a normal email/password form
 * instead of a button that can only fail.
 */
export default function GoogleSignInButton({ onCredential, text = "signin_with" }) {
  const { theme } = useTheme();
  const containerRef = useRef(null);
  const [loadError, setLoadError] = useState(null);

  // Google invokes the callback it was initialised with, which would
  // otherwise capture the first render's props and go stale after a
  // re-render. The ref keeps it pointing at the current handler.
  const handlerRef = useRef(onCredential);
  handlerRef.current = onCredential;

  useEffect(() => {
    let cancelled = false;

    loadGsi()
      .then(() => {
        if (cancelled || !containerRef.current) return;
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (response) => handlerRef.current?.(response.credential),
        });
        window.google.accounts.id.renderButton(containerRef.current, {
          theme: theme === "dark" ? "filled_black" : "outline",
          size: "large",
          width: 320,
          text,
          shape: "rectangular",
        });
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err.message);
      });

    return () => {
      cancelled = true;
    };
    // theme is a dependency because the button is drawn by Google as static
    // markup — it has to be re-rendered to pick up a light/dark switch.
  }, [theme, text]);

  if (!GOOGLE_CLIENT_ID) return null;

  return (
    <div className="google-signin">
      <div className="google-signin-divider"><span>or</span></div>
      <div ref={containerRef} className="google-signin-button" />
      {loadError && <span className="hint">{loadError}</span>}
    </div>
  );
}
