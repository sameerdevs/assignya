// Only ever rendered by Vite's dev server (import.meta.env.DEV is false in
// a production build), so this never ships and never touches the real
// backend/LLM — every dev-skip handler that uses this works off fabricated
// data in devMocks.js instead of calling the API.
export default function DevSkipButton({ label = "Dev skip", onClick, style }) {
  if (!import.meta.env.DEV) return null;

  return (
    <button
      type="button"
      className="dev-skip-btn"
      onClick={onClick}
      style={style}
      title="Dev-only: skips ahead using fake data, no API/LLM calls"
    >
      {label} →
    </button>
  );
}
