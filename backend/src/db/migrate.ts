import 'dotenv/config';
import { pool } from './pool';
import { logger } from '../config/logger';

const MIGRATIONS = [
  /* ── 001: users ─────────────────────────────────────────────────────────── */
  `CREATE TABLE IF NOT EXISTS users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name          TEXT NOT NULL,
    email         TEXT UNIQUE,
    role          TEXT NOT NULL DEFAULT 'Full-Stack Developer',
    experience    INTEGER NOT NULL DEFAULT 3,
    skills        TEXT[] NOT NULL DEFAULT '{}',
    location      TEXT NOT NULL DEFAULT 'Remote',
    salary_expect TEXT,
    github_url    TEXT,
    profile_score INTEGER NOT NULL DEFAULT 70,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,

  /* ── 002: job_postings ───────────────────────────────────────────────────── */
  `CREATE TABLE IF NOT EXISTS job_postings (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_id     TEXT NOT NULL,
    source          TEXT NOT NULL,                    -- linkedin | naukri | wellfound | jsearch
    title           TEXT NOT NULL,
    company         TEXT NOT NULL,
    company_logo    TEXT,
    location        TEXT NOT NULL,
    job_type        TEXT NOT NULL DEFAULT 'Full-time',
    salary_min      INTEGER,
    salary_max      INTEGER,
    salary_currency TEXT DEFAULT 'INR',
    description     TEXT,
    skills_required TEXT[] NOT NULL DEFAULT '{}',
    apply_url       TEXT,
    posted_at       TIMESTAMPTZ,
    fetched_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    is_active       BOOLEAN NOT NULL DEFAULT true,
    domain          TEXT,
    company_size    TEXT,
    UNIQUE(external_id, source)
  )`,

  /* ── 003: job_analyses ───────────────────────────────────────────────────── */
  `CREATE TABLE IF NOT EXISTS job_analyses (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id           UUID NOT NULL REFERENCES job_postings(id) ON DELETE CASCADE,
    user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    match_score      INTEGER NOT NULL DEFAULT 0,
    callback_prob    INTEGER NOT NULL DEFAULT 0,
    ai_analysis      TEXT,
    ai_projects      JSONB,
    ai_connections   JSONB,
    callback_factors JSONB,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(job_id, user_id)
  )`,

  /* ── 004: user_jobs (saved / applied tracking) ───────────────────────────── */
  `CREATE TABLE IF NOT EXISTS user_jobs (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    job_id     UUID NOT NULL REFERENCES job_postings(id) ON DELETE CASCADE,
    status     TEXT NOT NULL DEFAULT 'saved',   -- saved | applied | interviewing | rejected | offer
    saved_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    applied_at TIMESTAMPTZ,
    notes      TEXT,
    UNIQUE(user_id, job_id)
  )`,

  /* ── 005: scan_logs ──────────────────────────────────────────────────────── */
  `CREATE TABLE IF NOT EXISTS scan_logs (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source       TEXT NOT NULL,
    status       TEXT NOT NULL,   -- success | error | partial
    jobs_found   INTEGER DEFAULT 0,
    jobs_new     INTEGER DEFAULT 0,
    error_msg    TEXT,
    duration_ms  INTEGER,
    scanned_at   TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,

  /* ── 006: market_stats ───────────────────────────────────────────────────── */
  `CREATE TABLE IF NOT EXISTS market_stats (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    stat_date    DATE NOT NULL UNIQUE,
    total_jobs   INTEGER NOT NULL DEFAULT 0,
    new_jobs     INTEGER NOT NULL DEFAULT 0,
    remote_jobs  INTEGER NOT NULL DEFAULT 0,
    top_skills   JSONB,
    salary_dist  JSONB,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,

  /* ── 007: indexes ────────────────────────────────────────────────────────── */
  `CREATE INDEX IF NOT EXISTS idx_job_postings_source    ON job_postings(source)`,
  `CREATE INDEX IF NOT EXISTS idx_job_postings_fetched   ON job_postings(fetched_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_job_postings_active    ON job_postings(is_active) WHERE is_active = true`,
  `CREATE INDEX IF NOT EXISTS idx_job_analyses_user      ON job_analyses(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_job_analyses_score     ON job_analyses(match_score DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_user_jobs_user_status  ON user_jobs(user_id, status)`,
  `CREATE INDEX IF NOT EXISTS idx_market_stats_date      ON market_stats(stat_date DESC)`,

  /* ── 008: updated_at trigger ─────────────────────────────────────────────── */
  `CREATE OR REPLACE FUNCTION set_updated_at()
   RETURNS TRIGGER AS $$
   BEGIN NEW.updated_at = now(); RETURN NEW; END;
   $$ LANGUAGE plpgsql`,

  `DO $$ BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_trigger WHERE tgname = 'trg_users_updated_at'
     ) THEN
       CREATE TRIGGER trg_users_updated_at
         BEFORE UPDATE ON users
         FOR EACH ROW EXECUTE FUNCTION set_updated_at();
     END IF;
   END $$`,

  `DO $$ BEGIN
     IF NOT EXISTS (
       SELECT 1 FROM pg_trigger WHERE tgname = 'trg_analyses_updated_at'
     ) THEN
       CREATE TRIGGER trg_analyses_updated_at
         BEFORE UPDATE ON job_analyses
         FOR EACH ROW EXECUTE FUNCTION set_updated_at();
     END IF;
   END $$`,
];

async function migrate() {
  logger.info('Running migrations...');
  const client = await pool.connect();
  try {
    for (const sql of MIGRATIONS) {
      await client.query(sql);
    }
    logger.info(`✓ ${MIGRATIONS.length} migration statements applied`);
  } finally {
    client.release();
    await pool.end();
  }
}

migrate().catch((err) => {
  logger.error({ err }, 'Migration failed');
  process.exit(1);
});
