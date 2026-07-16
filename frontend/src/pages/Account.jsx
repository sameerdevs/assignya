import { useEffect, useState } from "react";
import AppLayout from "../components/AppLayout.jsx";
import { api } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";

const SENTENCE_LENGTHS = ["short", "medium", "long", "varied"];
const REGISTERS = ["plain", "moderate", "formal", "technical"];

export default function Account() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [attrs, setAttrs] = useState(null);
  const [connectorInput, setConnectorInput] = useState("");
  const [rawParagraph, setRawParagraph] = useState("");
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [saving, setSaving] = useState(false);
  const [reExtracting, setReExtracting] = useState(false);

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

  return (
    <AppLayout>
      <div className="page">
        <div className="page-header">
          <div>
            <h1>Account settings</h1>
            <p>Your writing style profile is fully visible and editable — it's never a black box.</p>
          </div>
        </div>

        {error && <div className="error-banner">{error}</div>}
        {success && <div className="warning-banner" style={{ background: "var(--color-status-done-bg)", color: "var(--color-status-done-text)", border: "1px solid #b7e4cd" }}>{success}</div>}

        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <h3 style={{ marginBottom: 4 }}>{user?.name}</h3>
          <p>{user?.email}</p>
        </div>

        {attrs && (
          <div className="card card-padded" style={{ marginBottom: 20 }}>
            <div className="page-header" style={{ marginBottom: 18 }}>
              <h3>Writing style</h3>
            </div>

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
            </div>

            <div className="style-attr-row">
              <label>Favored connector words (comma-separated, up to 6)</label>
              <input
                className="input"
                value={connectorInput}
                onChange={(e) => setConnectorInput(e.target.value)}
              />
            </div>

            <div className="style-attr-row">
              <label>Field of study</label>
              <input
                className="input"
                value={attrs.field_of_study || ""}
                onChange={(e) => setAttrs({ ...attrs, field_of_study: e.target.value })}
              />
            </div>

            <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
              {saving ? "Saving..." : "Save style profile"}
            </button>
          </div>
        )}

        <div className="card card-padded">
          <div className="page-header" style={{ marginBottom: 18 }}>
            <h3>About-you paragraph</h3>
          </div>
          <div className="field">
            <textarea
              className="textarea"
              rows={8}
              value={rawParagraph}
              onChange={(e) => setRawParagraph(e.target.value)}
            />
            <span className="hint">
              Editing this and re-analyzing will overwrite the attributes above with a fresh
              extraction.
            </span>
          </div>
          <button className="btn btn-secondary" onClick={handleReExtract} disabled={reExtracting}>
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
