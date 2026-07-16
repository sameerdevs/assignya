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

## Deploying (Netlify frontend + Render backend)

Netlify only hosts static sites, so the split is: **frontend on Netlify**,
**backend (API + worker + Postgres + Redis) on Render**.

### 1. Backend + data stores on Render

1. Push this repo to GitHub (already done if you're reading this there).
2. In Render, choose **New > Blueprint**, point it at this repo. It reads
   [`render.yaml`](render.yaml) and creates three resources: the API web
   service, a Postgres database, and a Key Value (Redis) instance, all wired
   together automatically.
3. Render will prompt for the secrets marked `sync: false` on the API
   service:
   - `ANTHROPIC_API_KEY` — **optional**. Leave it blank to try the app
     without paying for anything; every screen works except the actual AI
     draft generation step, which fails with a clear on-screen error instead
     of crashing. Add a real key later if/when you want generation to work.
   - `FRONTEND_URL` — leave blank for the first deploy, you'll fill it in
     after step 2 below once you have the Netlify URL.
4. The build command (`npm install && npm run migrate`) runs the Postgres
   schema migration automatically on every deploy. (Free Render services
   don't support `preDeployCommand`, so this runs at build time instead —
   the migration is idempotent, so re-running it on every deploy is
   harmless.)
5. Note the API service's public URL, e.g. `https://draft-assistant-api.onrender.com`.

**Why there's no separate worker service:** Render's free tier doesn't
support the standalone "background worker" service type at all (it's paid
only). `RUN_WORKER_INLINE=true` on the API service makes the same process
that serves HTTP also drain the BullMQ generation queue — see
`startGenerationWorker()` in
[generationWorker.js](backend/src/workers/generationWorker.js), called from
[server.js](backend/src/server.js). Locally, or on a paid Render plan, you
can still run `npm run worker` as a separate process instead and leave
`RUN_WORKER_INLINE` unset/false.

Free-tier notes: the web service spins down after 15 minutes idle (first
request after that is slow — and since the worker lives in the same
process, a queued job won't be picked up until that cold start finishes),
the free Postgres expires after 30 days, and the backend's local filesystem
(`uploads/`, `output/`) is ephemeral — files don't survive a redeploy. Fine
for a demo; swap in persistent object storage (S3-compatible) and a paid
plan with a real worker before treating this as a real deployment.

### 2. Frontend on Netlify

1. In Netlify, **Add new site > Import an existing project**, pick this repo.
   It reads [`netlify.toml`](netlify.toml) (base directory `frontend`, build
   `npm run build`, publish `dist`) automatically.
2. Set the environment variable `VITE_API_URL` to the Render API URL from
   above (no trailing slash), then deploy.
3. Copy the resulting Netlify URL back into the `FRONTEND_URL` env var on the
   Render API service (step 3 above) so CORS allows it, and redeploy the API
   service.

At that point signup, generation, review, and export all work against the
live backend — just make sure `ANTHROPIC_API_KEY` is set on both the API and
worker services, or generation jobs will fail with a clear error (the same
behavior verified locally without a key).
