export default function SectionHeader({ icon, title, description }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: icon ? 8 : 0 }}>
        {icon && <span style={{ color: "var(--color-primary)", display: "flex" }}>{icon}</span>}
        <h3 style={{ margin: 0 }}>{title}</h3>
      </div>
      {description && (
        <p style={{ marginTop: 4, fontSize: "0.85rem", color: "var(--color-ink-muted)" }}>{description}</p>
      )}
    </div>
  );
}
