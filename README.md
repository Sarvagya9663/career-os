# Career OS — AI-Powered Job Tracker

An automated job-hunting system that scrapes **LinkedIn, Naukri, Wellfound, Indeed** every 24 hours, ranks every listing against your profile using a 5-factor scoring model, generates **Claude-powered analysis**, personalised **project ideas**, and **LinkedIn connection suggestions** per job — all in a production-ready full-stack app.

---

## Stack

| Layer      | Tech                                      |
|------------|-------------------------------------------|
| Frontend   | Next.js 14 (App Router) · TypeScript · SWR · Chart.js |
| Backend    | Node.js · Express · TypeScript            |
| Database   | PostgreSQL (Railway managed)              |
| AI         | Anthropic Claude (`claude-sonnet-4-20250514`) |
| Job APIs   | RapidAPI — JSearch, LinkedIn, Naukri, Wellfound |
| Cron       | `node-cron` (runs inside Railway)         |
| Deploy     | Frontend → Vercel · Backend → Railway     |

---

## Project Structure

```
career-os/
├── backend/
│   └── src/
│       ├── db/           # Postgres pool, migrations, seed
│       ├── config/       # Logger, types
│       ├── services/     # Job adapters, AI service, ingestion
│       ├── jobs/         # Cron scan orchestrator
│       ├── routes/       # Express routers (jobs, user, market, scan)
│       ├── middleware/   # Rate limiters
│       └── index.ts      # App entry point
├── frontend/
│   └── src/
│       ├── app/          # Next.js App Router pages + global CSS
│       ├── components/   # Dashboard, JobBoard, JobCard, Analytics…
│       ├── hooks/        # SWR data hooks
│       └── lib/          # Typed API client
├── railway.json          # Railway deploy config
├── vercel.json           # Vercel deploy config
└── package.json          # Monorepo root
```

---

## Local Setup

### Prerequisites
- Node.js 20+
- PostgreSQL 15+ (or use Railway locally via `railway run`)
- Accounts: [RapidAPI](https://rapidapi.com), [Anthropic](https://console.anthropic.com)

### 1 — Clone & install

```bash
git clone https://github.com/YOUR_USERNAME/career-os
cd career-os
npm install         # installs root + both workspaces
```

### 2 — Backend env

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env`:

```env
DATABASE_URL=postgresql://postgres:password@localhost:5432/career_os
PGSSL=false
ANTHROPIC_API_KEY=sk-ant-...
RAPIDAPI_KEY=your_rapidapi_key
PORT=4000
NODE_ENV=development
CORS_ORIGIN=http://localhost:3000
CRON_SECRET=any_random_string
```

### 3 — Frontend env

```bash
cp frontend/.env.example frontend/.env.local
# NEXT_PUBLIC_API_URL is unused in dev — Next.js proxies /api to localhost:4000
```

### 4 — Database

```bash
# Create the database
createdb career_os

# Run migrations (creates all 6 tables)
npm run db:migrate

# Seed default user + 30 days market history
npm run db:seed
```

### 5 — Run

```bash
npm run dev       # starts backend :4000 and frontend :3000 concurrently
```

Open [http://localhost:3000](http://localhost:3000)

### 6 — Test a scan

```bash
# Trigger a manual scan (requires RapidAPI key)
npm run cron:run --workspace=backend
```

---

## RapidAPI Setup

Sign up at [rapidapi.com](https://rapidapi.com) and subscribe (free tier) to these APIs:

| API | Free Tier | Used For |
|-----|-----------|----------|
| [JSearch](https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch) | 200 req/month | LinkedIn + Indeed + Glassdoor |
| [LinkedIn Job Search](https://rapidapi.com/rockapis-rockapis-default/api/linkedin-job-search-api) | 100 req/month | LinkedIn direct |
| [Naukri Jobs Search](https://rapidapi.com/mgujjargamingm/api/naukri-com-jobs-search) | 100 req/month | Naukri.com |
| [Wellfound API](https://rapidapi.com/belchiorarkad-FqvHs2EDOtP/api/wellfound-api) | 100 req/month | Wellfound (AngelList) |

Copy the single `X-RapidAPI-Key` from any API — it's the same key for all of them.

---

## Deploy to Railway (Backend + Database)

1. Push your code to GitHub
2. Go to [railway.app](https://railway.app) → New Project → Deploy from GitHub
3. Select your repo
4. Click **Add Plugin** → **PostgreSQL** — Railway auto-sets `DATABASE_URL`
5. Add these environment variables in Railway dashboard:

```
ANTHROPIC_API_KEY   = sk-ant-...
RAPIDAPI_KEY        = your_key
NODE_ENV            = production
PORT                = 4000
CORS_ORIGIN         = https://your-app.vercel.app
CRON_SECRET         = generate_with_openssl_rand_hex_32
CRON_SCHEDULE       = 0 6 * * *
PGSSL               = true
```

6. After first deploy, run migrations via Railway shell:
```bash
npm run db:migrate
npm run db:seed
```

7. Copy your Railway app URL (e.g. `https://career-os.up.railway.app`)

---

## Deploy to Vercel (Frontend)

1. Go to [vercel.com](https://vercel.com) → New Project → Import GitHub repo
2. Set **Root Directory** to `frontend`
3. Add environment variable:
```
NEXT_PUBLIC_API_URL = https://career-os.up.railway.app
```
4. Deploy → your frontend is live

---

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/health` | Health check + DB ping |
| GET | `/api/user/default/profile` | Get default user |
| PATCH | `/api/user/:id` | Update profile |
| GET | `/api/user/:id/tracked-jobs` | Saved/applied jobs |
| GET | `/api/jobs?userId=` | List jobs ranked by match |
| GET | `/api/jobs/:id?userId=` | Single job with analysis |
| POST | `/api/jobs/:id/analyse` | Generate AI analysis |
| PATCH | `/api/jobs/:id/status` | Save/apply/track a job |
| GET | `/api/market/stats?days=30` | 30-day market chart data |
| GET | `/api/market/today` | Today's snapshot stats |
| GET | `/api/market/skill-demand` | Skill demand percentages |
| GET | `/api/market/scan-logs` | Recent scan history |
| POST | `/api/scan` | Trigger manual scan |
| GET | `/api/scan/status` | Last scan status per source |

---

## Cron Schedule

The backend registers a `node-cron` job on startup (production only). Default: **6:00 AM daily**.

To change: set `CRON_SCHEDULE` env var to any valid cron expression, e.g.:
- `0 */12 * * *` — twice daily
- `0 8,18 * * *` — 8am and 6pm

Railway also supports HTTP cron triggers — add a cron service that `POST /api/scan` with header `x-cron-secret: YOUR_SECRET`.

---

## Customisation

**Add more job sources** — create a new file in `backend/src/services/` following the adapter pattern, then import it in `scanJob.ts`.

**Change search terms** — edit the `SEARCH_TERMS` array in `backend/src/jobs/scanJob.ts`.

**Adjust scoring** — tweak `computeMatchScore` and `computeCallbackProb` in `backend/src/services/aiService.ts`.

**Add email notifications** — install `nodemailer`, call it at the end of `runScanJob()` with new high-match jobs.

---

## License

MIT — build, ship, own it.
