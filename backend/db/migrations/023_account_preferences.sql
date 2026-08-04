-- Per-user defaults for new projects (see routes/account.js's PUT
-- /account/preferences, and Generate.jsx which prefills its form from
-- these). NULL citation style means "Let AI determine", matching the
-- existing dropdown's empty-string option; output format always has a
-- concrete default since the form never leaves it blank.
ALTER TABLE users ADD COLUMN IF NOT EXISTS default_citation_style TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS default_output_format TEXT NOT NULL DEFAULT 'docx';
