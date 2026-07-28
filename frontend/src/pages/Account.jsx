import { useEffect, useState } from "react";
import AppLayout from "../components/AppLayout.jsx";
import { api } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { UsersIcon, SparkleIcon, DocumentPenIcon } from "../components/icons.jsx";

const SENTENCE_LENGTHS = ["short", "medium", "long", "varied"];
const REGISTERS = ["plain", "moderate", "formal", "technical"];
const ACADEMIC_LEVELS = ["High school", "Undergraduate", "Graduate", "Doctoral", "Other"];

const SENTENCE_LENGTH_HINT = "How long your sentences typically run, used to pace each draft's prose.";
const REGISTER_HINT = "How formal or technical your natural word choice is.";
const CONNECTOR_HINT = "Transition words you tend to reach for, like \"however\" or \"additionally.\"";
const FIELD_OF_STUDY_HINT = "Grounds examples and terminology in your subject area.";

function SectionHeader({ icon, title, description }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ color: "var(--color-primary)", display: "flex" }}>{icon}</span>
        <h3 style={{ margin: 0 }}>{title}</h3>
      </div>
      {description && (
        <p style={{ marginTop: 4, fontSize: "0.85rem", color: "var(--color-ink-muted)" }}>{description}</p>
      )}
    </div>
  );
}

export default function Account() {
  const { user, refreshUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [attrs, setAttrs] = useState(null);
  const [connectorInput, setConnectorInput] = useState("");
  const [rawParagraph, setRawParagraph] = useState("");
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [saving, setSaving] = useState(false);
  const [reExtracting, setReExtracting] = useState(false);

  const [name, setName] = useState("");
  const [academicLevel, setAcademicLevel] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const load = async () => {
    try {
      const { styleProfile } = await api.getStyleProfile();
      setProfile(styleProfile);
      setAttrs(styleProfile.extracted_attributes || {});
      setConnectorInput((styleProfile.extracted_attributes?.connector_words || []).join(", "));
      setRawParagraph(styleProfile.raw_paragraph || "");
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setAcademicLevel(user.academic_level || "");
    }
  }, [user]);

  const profileDirty = user && (name !== user.name || academicLevel !== (user.academic_level || ""));

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    setError(null);
    setSuccess(null);
    try {
      await api.updateMe({ name, academicLevel });
      await refreshUser();
      setSuccess("Profile updated.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const connector_words = connectorInput
        .split(",")
        .map((w) => w.trim())
        .filter(Boolean)
        .slice(0, 6);
      const { styleProfile } = await api.updateStyleProfile({ ...attrs, connector_words });
      setProfile(styleProfile);
      setAttrs(styleProfile.extracted_attributes);
      setSuccess("Style profile updated.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleReExtract = async () => {
    setReExtracting(true);
    setError(null);
    setSuccess(null);
    try {
      const { styleProfile } = await api.reExtractStyleProfile(rawParagraph);
      setProfile(styleProfile);
      setAttrs(styleProfile.extracted_attributes);
      setConnectorInput((styleProfile.extracted_attributes?.connector_words || []).join(", "));
      setSuccess("Re-analyzed your paragraph and updated the style profile.");
    } catch (err) {
      setError(err.message);
    } finally {
      setReExtracting(false);
    }
  };

  const paragraphCharCount = rawParagraph.trim().length;
  const paragraphValid = paragraphCharCount >= 150 && paragraphCharCount <= 2000;

  return (
    <AppLayout>
      <div className="page">
        <div className="page-header">
          <div>
            <h1>Account settings</h1>
            <p>Manage your profile and see exactly how your drafts are personalized to your writing.</p>
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}
        {success && (
          <div
            className="warning-banner"
            style={{
              background: "var(--color-status-done-bg)",
              color: "var(--color-status-done-text)",
              border: "1px solid #b7e4cd",
            }}
          >
            {success}
          </div>
        )}

        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <SectionHeader
            icon={<UsersIcon width={22} height={22} />}
            title="Profile"
            description="Your name and academic level shape the tone and depth of every draft."
          />

          <div className="two-col">
            <div className="field">
              <label>Full name</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label>Academic level</label>
              <select className="select" value={academicLevel} onChange={(e) => setAcademicLevel(e.target.value)}>
                {ACADEMIC_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
              <span className="hint">Used to calibrate vocabulary and argument depth in drafts.</span>
            </div>
          </div>

          <div className="field">
            <label>Email</label>
            <input className="input" value={user?.email || ""} disabled />
            <span className="hint">Email can't be changed here.</span>
          </div>

          <button
            className="btn btn-primary"
            onClick={handleSaveProfile}
            disabled={savingProfile || !profileDirty}
          >
            {savingProfile ? "Saving..." : "Save profile"}
          </button>
        </div>

        {attrs && (
          <div className="card card-padded" style={{ marginBottom: 20 }}>
            <SectionHeader
              icon={<SparkleIcon width={22} height={22} />}
              title="Writing style"
              description="Extracted from your writing sample once, at signup. Adjust anything that doesn't feel right, it's used to match the voice of every draft."
            />

            <div className="style-attr-row">
              <label>Sentence length</label>
              <select
                className="select"
                value={attrs.sentence_length || "varied"}
                onChange={(e) => setAttrs({ ...attrs, sentence_length: e.target.value })}
              >
                {SENTENCE_LENGTHS.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <span className="hint">{SENTENCE_LENGTH_HINT}</span>
            </div>

            <div className="style-attr-row">
              <label>Vocabulary register</label>
              <select
                className="select"
                value={attrs.vocabulary_register || "moderate"}
                onChange={(e) => setAttrs({ ...attrs, vocabulary_register: e.target.value })}
              >
                {REGISTERS.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <span className="hint">{REGISTER_HINT}</span>
            </div>

            <div className="style-attr-row">
              <label>Favored connector words (comma-separated, up to 6)</label>
              <input
                className="input"
                value={connectorInput}
                onChange={(e) => setConnectorInput(e.target.value)}
              />
              <span className="hint">{CONNECTOR_HINT}</span>
            </div>

            <div className="style-attr-row">
              <label>Field of study</label>
              <input
                className="input"
                value={attrs.field_of_study || ""}
                onChange={(e) => setAttrs({ ...attrs, field_of_study: e.target.value })}
              />
              <span className="hint">{FIELD_OF_STUDY_HINT}</span>
            </div>

            <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : "Save style profile"}
            </button>
          </div>
        )}

        <div className="card card-padded">
          <SectionHeader
            icon={<DocumentPenIcon width={22} height={22} />}
            title="About-you paragraph"
            description="The source text your style profile was extracted from. Rewrite it and re-analyze anytime your voice changes."
          />
          <div className="field">
            <textarea
              className="textarea"
              rows={8}
              value={rawParagraph}
              onChange={(e) => setRawParagraph(e.target.value)}
            />
            <span className="hint" style={{ color: paragraphValid ? undefined : "#c53030" }}>
              {paragraphCharCount} / 150-2000 characters. Editing this and re-analyzing will overwrite
              the attributes above with a fresh extraction.
            </span>
          </div>
          <button
            className="btn btn-secondary"
            onClick={handleReExtract}
            disabled={reExtracting || !paragraphValid}
          >
            {reExtracting ? "Re-analyzing..." : "Re-analyze paragraph"}
          </button>
          {profile?.updated_at && (
            <p style={{ marginTop: 12, fontSize: "0.78rem" }}>
              Last updated {new Date(profile.updated_at).toLocaleString()}
            </p>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
