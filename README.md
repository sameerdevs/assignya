# Personalized Academic Draft Assistant

A drafting and formatting tool for students: upload an assignment brief and
formatting guidelines, set a tone preference, and get a first draft to
**review and edit before export**. This is not a submission-ready generator —
export is only reachable after an explicit review step.

## Product constraints baked into the implementation

- **Mandatory review step.** `Generate -> Review/Edit -> Export` is the only
  path. `generation_jobs.status` can only reach `done` after `reviewed_at` is
  set (enforced by a DB `CHECK` constraint, not just app logic), and the only
  route that can set `status = done` is the explicit export action
  ([backend/src/routes/export.js](backend/src/routes/export.js)).
- **No detection-evasion features.** The tone slider adjusts drafting style
  only. There is no detector-score preview or "humanization" pass anywhere in
  the codebase.
- **AI-generation disclosure metadata.** Every exported file carries a
  machine-readable disclosure marker: a custom XML property in `.docx`
  ([docxRenderer.js](backend/src/renderers/docxRenderer.js)) and a stamped
  Info-dictionary entry in `.pdf`
  ([pdfRenderer.js](backend/src/renderers/pdfRenderer.js)). The same record is
  persisted in `generation_jobs.disclosure_metadata`
  ([disclosureMetadata.js](backend/src/services/disclosureMetadata.js)) ahead
  of EU AI Act Article 50(2).
- **Transparent style profile.** The extracted style profile is fully visible
  and editable at any time under Account settings — never a black box.

## Stack

- **Backend**: Node.js + Express, JWT auth (bcrypt-hashed passwords)
- **Frontend**: React + Vite
- **Database**: PostgreSQL
- **Job queue**: Redis + BullMQ (generation runs async in a separate worker
  process; the frontend polls job status)
- **File rendering**: `docx` for Word; LibreOffice headless (`soffice`) for
  PDF, converting the same docx for exact formatting parity, with a direct
  PDFKit fallback when LibreOffice isn't installed
- **LLM**: Anthropic API (`@anthropic-ai/sdk`)

## Repo layout

```
backend/
  db/migrations/       Postgres schema (users, style_profiles, generation_jobs)
  src/routes/           auth, account, generation, review, export
  src/services/         LLM client, style extraction, draft generation, queue, disclosure metadata
  src/renderers/        Markdown -> docx / PDF, shared intermediate representation
  src/workers/          BullMQ worker that turns queued jobs into awaiting_review drafts
frontend/
  src/pages/             Signup, Login, Dashboard, Generate, Review, Account
  src/context/           Auth context (JWT stored in localStorage)
  src/api/               Thin fetch client
  src/styles/            Blue/white design system (CSS variables + shared components)
```

## Running locally

### 1. Postgres + Redis

Either `docker compose up -d` (see `docker-compose.yml`), or use local
installs:

```bash
createdb draftassist   # plus a matching role, see backend/.env.example
redis-server
```

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env   # fill in DATABASE_URL, REDIS_URL, ANTHROPIC_API_KEY
npm run migrate
npm run dev             # API server
npm run worker          # in a second terminal: generation worker
```

Without `ANTHROPIC_API_KEY` set, signup still succeeds (style extraction is
best-effort) and generation jobs will fail cleanly with a clear error message
surfaced in the UI — this was verified during development.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev
```

Vite proxies `/api` and `/files` to the backend (see `vite.config.js`).

## MVP status

Build order followed the spec: auth + style profile extraction, generate ->
queue -> LLM draft -> awaiting_review, the mandatory review/edit screen,
docx/PDF renderers with disclosure metadata, and job status polling +
download. Verified end-to-end locally: signup, dashboard empty state, job
creation/queueing/failure handling, and the review -> export flow (including
the `done_requires_review` DB constraint and the disclosure metadata actually
landing in the exported `.docx`).

Deferred, per spec: PPTX/XLSX output, billing, org/team accounts,
regenerate-from-history, and formatting chip presets beyond APA/MLA/Chicago.
