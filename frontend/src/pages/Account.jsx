import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import AppLayout from "../components/AppLayout.jsx";
import Seo from "../components/Seo.jsx";
import ThemeToggle from "../components/ThemeToggle.jsx";
import PlanUsagePanel from "../components/PlanUsagePanel.jsx";
import SectionHeader from "../components/SectionHeader.jsx";
import { api } from "../api/client.js";
import { useAuth } from "../context/AuthContext.jsx";
import { UsersIcon, SparkleIcon, DocumentPenIcon, MoonIcon, TrashIcon } from "../components/icons.jsx";

const SENTENCE_LENGTHS = ["short", "medium", "long", "varied"];
const REGISTERS = ["plain", "moderate", "formal", "technical"];
const WRITING_TONES = ["formal", "balanced", "conversational"];
const ARGUMENT_STRUCTURES = ["point-by-point", "narrative", "conclusion-first"];
const ACADEMIC_LEVELS = ["High school", "Undergraduate", "Graduate", "Doctoral", "Other"];

const SENTENCE_LENGTH_HINT = "How long your sentences typically run, used to pace each draft's prose.";
const REGISTER_HINT = "How formal or technical your natural word choice is.";
const TONE_HINT = "How formal or relaxed the overall voice of a draft should feel.";
const STRUCTURE_HINT = "How arguments are organized: one point at a time, a running narrative, or the conclusion stated up front.";
const CONNECTOR_HINT = "Transition words you tend to reach for, like \"however\" or \"additionally.\"";
const FIELD_OF_STUDY_HINT = "Grounds examples and terminology in your subject area.";

export default function Account() {
  const { user, refreshUser, logout } = useAuth();
  const navigate = useNavigate();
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

  const handleChangePassword = async () => {
    setError(null);
    setSuccess(null);
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation don't match.");
      return;
    }
    setChangingPassword(true);
    try {
      await api.updatePassword({ currentPassword, newPassword });
      setSuccess("Password changed.");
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

        {/* Section 1 — Account */}
        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <SectionHeader
            icon={<UsersIcon width={22} height={22} />}
            title="Account"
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

          <div style={{ marginTop: 22, paddingTop: 18, borderTop: "1px solid var(--color-border)" }}>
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
        </div>

        {/* Section — Appearance */}
        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <SectionHeader
            icon={<MoonIcon width={22} height={22} />}
            title="Appearance"
            description="Choose how Assignya looks on this device. This is saved to this browser only."
          />
          <ThemeToggle showLabel />
        </div>

        {/* Section 2 — Writing style profile */}
        {attrs && (
          <div className="card card-padded" style={{ marginBottom: 20 }}>
            <SectionHeader
              icon={<SparkleIcon width={22} height={22} />}
              title="Writing Style Profile"
              description="These settings tell Assignya how to write drafts that sound like you. They're extracted automatically from your writing sample below, but you can also adjust them manually."
            />

            <div className="style-attr-row">
              <label>Sentence Length</label>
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
              <label>Vocabulary Register</label>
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
              <label>Writing Tone</label>
              <select
                className="select"
                value={attrs.writing_tone || "balanced"}
                onChange={(e) => setAttrs({ ...attrs, writing_tone: e.target.value })}
              >
                {WRITING_TONES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <span className="hint">{TONE_HINT}</span>
            </div>

            <div className="style-attr-row">
              <label>Argument Structure</label>
              <select
                className="select"
                value={attrs.argument_structure || "point-by-point"}
                onChange={(e) => setAttrs({ ...attrs, argument_structure: e.target.value })}
              >
                {ARGUMENT_STRUCTURES.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
              <span className="hint">{STRUCTURE_HINT}</span>
            </div>

            <div className="style-attr-row">
              <label>Favored Connector Words (comma-separated, up to 6)</label>
              <input
                className="input"
                value={connectorInput}
                onChange={(e) => setConnectorInput(e.target.value)}
              />
              <span className="hint">{CONNECTOR_HINT}</span>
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

        {/* Section 3 — Writing sample */}
        <div className="card card-padded" style={{ marginBottom: 20 }}>
          <SectionHeader
            icon={<DocumentPenIcon width={22} height={22} />}
            title="Writing Sample"
            description="The source text your style profile above was extracted from. Rewrite it and re-analyze to update those settings with a fresh extraction."
          />
          <div className="field">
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
          >
            {reExtracting ? "Re-analyzing..." : "Re-Analyze Paragraph"}
          </button>
        </div>

        {/* Section 4 — Plan & usage. See /plans for the same panel with a
            dedicated page around it — this lets it be reached either way. */}
        <div style={{ marginBottom: 20 }}>
          <PlanUsagePanel returnTo="/account" />
        </div>

        {/* Section 5 — Danger zone */}
        <div className="card card-padded" style={{ borderColor: "var(--color-status-failed-text)" }}>
          <SectionHeader
            icon={<TrashIcon width={22} height={22} />}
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
