import { useTheme } from "../context/ThemeContext.jsx";
import { SunIcon, MoonIcon } from "./icons.jsx";

export default function ThemeToggle({ className = "", showLabel = false }) {
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const label = isDark ? "Light mode" : "Dark mode";

  return (
    <button
      type="button"
      className={`theme-toggle-btn ${showLabel ? "theme-toggle-btn-labeled" : ""} ${className}`}
      onClick={toggleTheme}
      title={label}
      aria-label={label}
    >
      {isDark ? <SunIcon width={16} height={16} /> : <MoonIcon width={16} height={16} />}
      {showLabel && <span className="theme-toggle-label">{label}</span>}
    </button>
  );
}
