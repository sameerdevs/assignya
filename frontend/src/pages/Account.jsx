import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import Seo from "../components/Seo.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import SectionHeader from "../components/SectionHeader.jsx";
import { api, downloadJson, setToken } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";

// "" is always first — lets a dimension be explicitly left unset so
// generation falls back to its own default for it (see generate.js's
// styleDescription, which already treats a missing value this way).
const SENTENCE_LENGTHS = ["", "short", "medium", "long", "varied"];
const REGISTERS = ["", "plain", "moderate", "formal", "technical"];
const WRITING_TONES = ["", "formal", "balanced", "conversational"];
const ARGUMENT_STRUCTURES = ["", "point-by-point", "narrative", "conclusion-first"];
const ACADEMIC_LEVELS = ["High school", "Undergraduate", "Graduate", "Doctoral", "Other"];
const CITATION_STYLE_OPTIONS = ["", "APA", "MLA", "Chicago", "Harvard", "IEEE"];

// Stored values stay lowercase/hyphenated (what generate.js expects) —
// this only affects the label shown in the dropdown.
function titleCase(value) {
  if (!value) return "Let Assignya Determine";
  return value.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

const SENTENCE_LENGTH_HINT = "How long your sentences typically run, used to pace each draft's prose.";
const REGISTER_HINT = "How formal or technical your natural word choice is.";
const TONE_HINT = "How formal or relaxed the overall voice of a draft should feel.";
const STRUCTURE_HINT = "How arguments are organized: one point at a time, a running narrative, or the conclusion stated up front.";
const FIELD_OF_STUDY_HINT = "Grounds examples and terminology in your subject area.";

export default function Account() {
  const { user, refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [attrs, setAttrs] = useState(null);
  const [rawParagraph, setRawParagraph] = useState("");
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [saving, setSaving] = useState(false);
  const [reExtracting, setReExtracting] = useState(false);
  const [usage, setUsage] = useState(null);
  const [exporting, setExporting] = useState(false);

  const [name, setName] = useState("");
  const [academicLevel, setAcademicLevel] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);

  const [defaultCitationStyle, setDefaultCitationStyle] = useState("");
  const [defaultOutputFormat, setDefaultOutputFormat] = useState("docx");
  const [savingPreferences, setSavingPreferences] = useState(false);

  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  const [showDeleteForm, setShowDeleteForm] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    try {
      const { styleProfile } = await api.getStyleProfile();
      setProfile(styleProfile);
      setAttrs(styleProfile.extracted_attributes || {});
      setRawParagraph(styleProfile.raw_paragraph || "");
    } catch (err) {
      setError(err.message);
    }
    try {
      const { usage } = await api.getUsage();
      setUsage(usage);
    } catch {
      // Non-critical — the billing summary card just won't render.
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setAcademicLevel(user.academic_level || "");
      setDefaultCitationStyle(user.default_citation_style || "");
      setDefaultOutputFormat(user.default_output_format || "docx");
    }
  }, [user]);

  const profileDirty = user && (name !== user.name || academicLevel !== (user.academic_level || ""));
  const preferencesDirty =
    user &&
    (defaultCitationStyle !== (user.default_citation_style || "") ||
      defaultOutputFormat !== (user.default_output_format || "docx"));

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

  const handleSavePreferences = async () => {
    setSavingPreferences(true);
    setError(null);
    setSuccess(null);
    try {
      await api.updatePreferences({ defaultCitationStyle, defaultOutputFormat });
      await refreshUser();
      setSuccess("Preferences updated.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingPreferences(false);
    }
  };

  const handleChangePassword = async () => {
    setError(null);
    setSuccess(null);
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation don't match.");
      return;
    }
    setChangingPassword(true);
    try {
      const { token } = await api.updatePassword({ currentPassword, newPassword });
      // Changing the password revokes every token issued before it, this
      // tab's included. The server hands back a fresh one so the person who
      // just changed it isn't bounced to the login screen — while any other
      // session (including an attacker's) is signed out, which is the point.
      if (token) setToken(token);
      setSuccess("Password changed. Any other devices signed in to this account have been signed out.");
      setShowPasswordForm(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setError(err.message);
    } finally {
      setChangingPassword(false);
    }
  };

  const handleExportData = async () => {
    setExporting(true);
    setError(null);
    try {
      const data = await api.exportAccountData();
      downloadJson(data, "assignya-data-export.json");
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  // Password-confirmed and irreversible — see routes/account.js's
  // DELETE /account/me, which cancels any active Stripe subscription,
  // deletes the Stripe customer, and deletes the user row (cascading to
  // their jobs/style profile). Logs out and redirects on success since the
  // account (and its token) no longer exists.
  const handleDeleteAccount = async () => {
    setError(null);
    setDeleting(true);
    try {
      await api.deleteAccount(deletePassword);
      logout();
      navigate("/");
    } catch (err) {
      setError(err.message);
      setDeleting(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const { styleProfile } = await api.updateStyleProfile(attrs);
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
      setSuccess("Re-analyzed your writing sample and updated the style profile above.");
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
      <Seo noindex path="/account" />
      <div className="page">
        <div className="page-header">
          <div>
            <h1>Account Settings</h1>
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

        {/* Profile */}
        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <SectionHeader
            title="Profile"
            description="Your name and academic level shape the tone and depth of every draft."
          />

          <div className="two-col">
            <div className="field">
              <label>Full Name</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="field">
              <label>Academic Level</label>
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
            {savingProfile ? "Saving..." : "Save Profile"}
          </button>
        </div>

        {/* Security */}
        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <SectionHeader
            title="Security"
            description="Manage your password."
          />
          {!showPasswordForm ? (
            <button className="btn btn-secondary" onClick={() => setShowPasswordForm(true)}>
              Change Password
            </button>
          ) : (
            <div>
              <div className="field">
                <label>Current Password</label>
                <input
                  className="input"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </div>
              <div className="two-col">
                <div className="field">
                  <label>New Password</label>
                  <input
                    className="input"
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <span className="hint">At least 8 characters.</span>
                </div>
                <div className="field">
                  <label>Confirm New Password</label>
                  <input
                    className="input"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  className="btn btn-primary"
                  onClick={handleChangePassword}
                  disabled={changingPassword || !currentPassword || !newPassword}
                >
                  {changingPassword ? "Updating..." : "Update Password"}
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowPasswordForm(false);
                    setCurrentPassword("");
                    setNewPassword("");
                    setConfirmPassword("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Writing Style — sample first (the source), then the attributes
            extracted from it, since that's the actual order of dependency. */}
        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <SectionHeader
            title="Writing Style"
            description="A sample of your writing, and the style profile Assignya extracted from it. Both shape how every draft sounds."
          />

          <div className="field">
            <label>Writing Sample</label>
            <textarea
              className="textarea"
              rows={8}
              value={rawParagraph}
              onChange={(e) => setRawParagraph(e.target.value)}
            />
            <span className="hint" style={{ color: paragraphValid ? undefined : "var(--color-status-failed-text)" }}>
              {paragraphCharCount} / 150-2000 characters.
            </span>
            <div
              style={{
                marginTop: 10,
                padding: "10px 14px",
                borderRadius: "var(--radius-md)",
                background: "var(--color-surface-secondary)",
                fontSize: "0.85rem",
                color: "var(--color-ink-muted)",
              }}
            >
              <strong>Example:</strong> "I'm a second-year Business Management student. I write in
              fairly short sentences and try to get to the point quickly. I tend to use formal
              language but not overly academic, more like a professional email than a journal
              article. I usually build arguments step by step rather than opening with a
              conclusion."
            </div>
          </div>
          <button
            className="btn btn-secondary"
            onClick={handleReExtract}
            disabled={reExtracting || !paragraphValid}
            style={{ marginBottom: 22 }}
          >
            {reExtracting ? "Re-analyzing..." : "Re-Analyze Paragraph"}
          </button>

          {attrs && (
            <div style={{ paddingTop: 18, borderTop: "1px solid var(--color-border)" }}>
              <div className="style-attr-row">
                <label>Sentence Length</label>
                <select
                  className="select"
                  value={attrs.sentence_length || ""}
                  onChange={(e) => setAttrs({ ...attrs, sentence_length: e.target.value })}
                >
                  {SENTENCE_LENGTHS.map((v) => (
                    <option key={v} value={v}>
                      {titleCase(v)}
                    </option>
                  ))}
                </select>
                <span className="hint">{SENTENCE_LENGTH_HINT}</span>
              </div>

              <div className="style-attr-row">
                <label>Vocabulary Register</label>
                <select
                  className="select"
                  value={attrs.vocabulary_register || ""}
                  onChange={(e) => setAttrs({ ...attrs, vocabulary_register: e.target.value })}
                >
                  {REGISTERS.map((v) => (
                    <option key={v} value={v}>
                      {titleCase(v)}
                    </option>
                  ))}
                </select>
                <span className="hint">{REGISTER_HINT}</span>
              </div>

              <div className="style-attr-row">
                <label>Writing Tone</label>
                <select
                  className="select"
                  value={attrs.writing_tone || ""}
                  onChange={(e) => setAttrs({ ...attrs, writing_tone: e.target.value })}
                >
                  {WRITING_TONES.map((v) => (
                    <option key={v} value={v}>
                      {titleCase(v)}
                    </option>
                  ))}
                </select>
                <span className="hint">{TONE_HINT}</span>
              </div>

              <div className="style-attr-row">
                <label>Argument Structure</label>
                <select
                  className="select"
                  value={attrs.argument_structure || ""}
                  onChange={(e) => setAttrs({ ...attrs, argument_structure: e.target.value })}
                >
                  {ARGUMENT_STRUCTURES.map((v) => (
                    <option key={v} value={v}>
                      {titleCase(v)}
                    </option>
                  ))}
                </select>
                <span className="hint">{STRUCTURE_HINT}</span>
              </div>

              <div className="style-attr-row">
                <label>Field of Study</label>
                <input
                  className="input"
                  value={attrs.field_of_study || ""}
                  onChange={(e) => setAttrs({ ...attrs, field_of_study: e.target.value })}
                />
                <span className="hint">{FIELD_OF_STUDY_HINT}</span>
              </div>

              <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
                {saving ? "Saving..." : "Save Style Profile"}
              </button>
              {profile?.updated_at && (
                <p style={{ marginTop: 12, fontSize: "0.78rem", color: "var(--color-ink-muted)" }}>
                  Last updated {new Date(profile.updated_at).toLocaleString()}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Preferences */}
        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <SectionHeader
            title="Preferences"
            description="Appearance, and the defaults every new project starts with."
          />
          <div style={{ marginBottom: 18 }}>
            <ThemeToggle showLabel />
            <span className="hint" style={{ display: "block", marginTop: 6 }}>
              Saved to this browser only.
            </span>
          </div>

          <div className="two-col" style={{ paddingTop: 18, borderTop: "1px solid var(--color-border)" }}>
            <div className="field">
              <label>Default Citation Style</label>
              <select
                className="select"
                value={defaultCitationStyle}
                onChange={(e) => setDefaultCitationStyle(e.target.value)}
              >
                {CITATION_STYLE_OPTIONS.map((style) => (
                  <option key={style} value={style}>
                    {style || "Let Assignya Determine"}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Default Output Format</label>
              <select
                className="select"
                value={defaultOutputFormat}
                onChange={(e) => setDefaultOutputFormat(e.target.value)}
              >
                <option value="docx">Word (.docx)</option>
                <option value="pdf">PDF</option>
              </select>
            </div>
          </div>
          <span className="hint" style={{ display: "block", marginBottom: 14 }}>
            Prefills every new project. You can still change either per project.
          </span>
          <button
            className="btn btn-primary"
            onClick={handleSavePreferences}
            disabled={savingPreferences || !preferencesDirty}
          >
            {savingPreferences ? "Saving..." : "Save Preferences"}
          </button>
        </div>

        {/* Billing summary — the full plan-switching UI lives at /plans;
            this is just enough to stay discoverable from here. */}
        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <SectionHeader
            title="Billing"
            description="Manage your plan, usage, buying extra words, and your referral link from a dedicated page."
          />
          <div className="two-col" style={{ marginBottom: 16 }}>
            <div className="field">
              <label>Current Plan</label>
              <p style={{ margin: 0, fontWeight: 600 }}>{usage ? usage.planName : "..."}</p>
            </div>
            <div className="field">
              <label>Words Used This Month</label>
              <p style={{ margin: 0, fontWeight: 600 }}>
                {usage
                  ? `${usage.wordsThisMonth.toLocaleString()} / ${
                      usage.wordLimit == null ? "N/A" : usage.wordLimit.toLocaleString()
                    }`
                  : "..."}
              </p>
            </div>
          </div>
          <Link to="/plans" className="btn btn-secondary">
            Manage Plan &amp; Usage
          </Link>
        </div>

        {/* Your Data */}
        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <SectionHeader
            title="Your Data"
            description="Download a copy of your profile, style profile, and every project's text as a single JSON file."
          />
          <button className="btn btn-secondary" onClick={handleExportData} disabled={exporting}>
            {exporting ? "Preparing..." : "Download My Data"}
          </button>
        </div>

        {/* Danger Zone */}
        <div className="card card-padded" style={{ borderColor: "var(--color-status-failed-text)" }}>
          <SectionHeader
            title="Danger Zone"
            description="Permanently delete your account, style profile, and all projects. This cannot be undone."
          />
          {!showDeleteForm ? (
            <button className="btn btn-secondary" onClick={() => setShowDeleteForm(true)}>
              Delete Account
            </button>
          ) : (
            <div>
              <div className="field">
                <label>Confirm your password to delete your account</label>
                <input
                  className="input"
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                />
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  className="btn btn-primary"
                  style={{ background: "var(--color-status-failed-text)", borderColor: "var(--color-status-failed-text)" }}
                  onClick={handleDeleteAccount}
                  disabled={deleting || !deletePassword}
                >
                  {deleting ? "Deleting..." : "Permanently Delete My Account"}
                </button>
                <button
                  className="btn btn-secondary"
                  onClick={() => {
                    setShowDeleteForm(false);
                    setDeletePassword("");
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppLayout>
  );
}
