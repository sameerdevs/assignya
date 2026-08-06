import { createContext, useContext, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

const STORAGE_KEY = "assignya_theme";
const ThemeContext = createContext(null);

// Public marketing pages (all wrapped in PublicLayout) are locked to light
// regardless of the stored/toggled theme — no dark mode toggle exists there
// at all. Single source of truth for that lock lives here (rather than a
// second effect in PublicLayout independently fighting over the same
// document.documentElement attribute) because effects fire child-before-
// parent on mount: PublicLayout's effect would apply "light" first, then
// this provider's own effect would immediately overwrite it back to
// whatever theme was stored, since it's the ancestor and always fires
// last in the same commit. That's what made a hard refresh on "/" (or
// clicking back into it) land back in dark mode.
const PUBLIC_LOCKED_PATHS = new Set(["/", "/privacy", "/terms", "/faq", "/contact"]);

function getInitialTheme() {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (stored === "light" || stored === "dark") return stored;
  // Default to light regardless of OS preference — dark mode is opt-in via
  // the toggle (Login/Signup, Account settings), not auto-detected.
  return "light";
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(getInitialTheme);
  const location = useLocation();
  const locked = PUBLIC_LOCKED_PATHS.has(location.pathname);
  const appliedTheme = locked ? "light" : theme;

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", appliedTheme);
    localStorage.setItem(STORAGE_KEY, theme);
  }, [appliedTheme, theme]);

  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));

  return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
