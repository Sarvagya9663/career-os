import { Router, Request, Response } from 'express';
import { query, queryOne } from '../db/pool';
import { logger } from '../config/logger';
import { adapterGenerate } from '../services/llmAdapter';

const router = Router();

// ─── GET /api/market/stats ─────────────────────────────────────────────────
// 30-day history for the trend charts


router.get('/insights', async (req, res) => {
  try {
    const result = await query(
      `SELECT *
       FROM market_insights
       ORDER BY generated_at DESC
       LIMIT 1`
    );

    if (!result.length) {
      return res.json({ message: 'No insights yet' });
    }

    res.json(result[0]);

  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch insights' });
  }
});
router.get('/stats', async (req: Request, res: Response) => {
  try {
    const days = Math.min(parseInt(req.query.days as string) || 30, 90);

    const rows = await query(
      `SELECT stat_date, total_jobs, new_jobs, remote_jobs, top_skills, salary_dist
       FROM market_stats
       ORDER BY stat_date DESC
       LIMIT $1`,
      [days]
    );

    // If no stats yet, generate from live data
    if (rows.length === 0) {
      const [live] = await query<any>(
        `SELECT
           COUNT(*)                                           AS total,
           COUNT(*) FILTER (WHERE location ILIKE '%remote%') AS remote,
           COUNT(*) FILTER (WHERE fetched_at::date = CURRENT_DATE) AS new_today
         FROM job_postings WHERE is_active = true`
      );
      return res.json([{
        stat_date:  new Date().toISOString().split('T')[0],
        total_jobs: parseInt(live.total),
        new_jobs:   parseInt(live.new_today),
        remote_jobs:parseInt(live.remote),
        top_skills: {},
        salary_dist:{},
      }]);
    }

    res.json(rows.reverse()); // chronological for charts
  } catch (err) {
    logger.error({ err }, 'GET /api/market/stats failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── GET /api/market/today ─────────────────────────────────────────────────
// Single snapshot for the stat cards

router.get('/today', async (_req: Request, res: Response) => {
  try {
    // Live counts directly from job_postings — always accurate
    const [counts] = await query<any>(
      `SELECT
         COUNT(*)                                                      AS total,
         COUNT(*) FILTER (WHERE location ILIKE '%remote%')            AS remote,
         COUNT(*) FILTER (WHERE fetched_at::date = CURRENT_DATE)      AS new_today,
         COUNT(*) FILTER (WHERE fetched_at > now() - INTERVAL '7 days') AS new_week,
         COUNT(DISTINCT company)                                       AS companies,
         COUNT(DISTINCT source)                                        AS sources
       FROM job_postings
       WHERE is_active = true`
    );

    // Source breakdown
    const sources = await query<any>(
      `SELECT source, COUNT(*) as count
       FROM job_postings WHERE is_active = true
       GROUP BY source ORDER BY count DESC`
    );

    // Domain breakdown
    const domains = await query<any>(
      `SELECT
         COALESCE(domain, 'other') as domain,
         COUNT(*) as count
       FROM job_postings WHERE is_active = true
       GROUP BY domain ORDER BY count DESC LIMIT 8`
    );

    // Recent hourly activity (last 24h)
    const hourly = await query<any>(
      `SELECT
         date_trunc('hour', fetched_at) AS hour,
         COUNT(*) AS count
       FROM job_postings
       WHERE fetched_at > now() - INTERVAL '24 hours'
       GROUP BY hour ORDER BY hour`
    );

    res.json({
      stat: {
        total_jobs:  parseInt(counts.total),
        remote_jobs: parseInt(counts.remote),
        new_jobs:    parseInt(counts.new_today),
        new_week:    parseInt(counts.new_week),
        companies:   parseInt(counts.companies),
        sources:     parseInt(counts.sources),
      },
      sources,
      domains,
      hourly,
    });
  } catch (err) {
    logger.error({ err }, 'GET /api/market/today failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── GET /api/market/skill-demand ──────────────────────────────────────────
// Real skill frequency from actual job data

router.get('/skill-demand', async (_req: Request, res: Response) => {
  try {
    const rows = await query<{ skill: string; count: string }>(
      `SELECT
         UNNEST(skills_required) AS skill,
         COUNT(*) AS count
       FROM job_postings
       WHERE is_active = true
       GROUP BY skill
       ORDER BY count DESC
       LIMIT 20`
    );

    if (rows.length === 0) {
      return res.json({});
    }

    const total = rows.reduce((sum, r) => sum + parseInt(r.count), 0);
    const result: Record<string, number> = {};
    for (const r of rows) {
      result[r.skill] = Math.round((parseInt(r.count) / total) * 100);
    }

    res.json(result);
  } catch (err) {
    logger.error({ err }, 'GET /api/market/skill-demand failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── GET /api/market/trending ──────────────────────────────────────────────
// Skills appearing in jobs posted in last 7 days vs older jobs

router.get('/trending', async (_req: Request, res: Response) => {
  try {
    // Skills in recent jobs (last 7 days)
    const recent = await query<{ skill: string; count: string }>(
      `SELECT UNNEST(skills_required) AS skill, COUNT(*) AS count
       FROM job_postings
       WHERE is_active = true AND fetched_at > now() - INTERVAL '7 days'
       GROUP BY skill ORDER BY count DESC LIMIT 15`
    );

    // Skills in older jobs
    const older = await query<{ skill: string; count: string }>(
      `SELECT UNNEST(skills_required) AS skill, COUNT(*) AS count
       FROM job_postings
       WHERE is_active = true AND fetched_at <= now() - INTERVAL '7 days'
       GROUP BY skill ORDER BY count DESC LIMIT 15`
    );

    // Build trend map — positive = rising, negative = falling
    const recentMap: Record<string, number> = {};
    const olderMap:  Record<string, number> = {};

    for (const r of recent) recentMap[r.skill] = parseInt(r.count);
    for (const r of older)  olderMap[r.skill]  = parseInt(r.count);

    const allSkills = [...new Set([
      ...recent.map((r) => r.skill),
      ...older.map((r)  => r.skill),
    ])];

    const trends = allSkills
      .map((skill) => {
        const r = recentMap[skill] ?? 0;
        const o = olderMap[skill]  ?? 0;
        const trend = o === 0 ? 100 : Math.round(((r - o) / o) * 100);
        return { skill, recent: r, older: o, trend };
      })
      .sort((a, b) => b.recent - a.recent)
      .slice(0, 12);

    res.json(trends);
  } catch (err) {
    logger.error({ err }, 'GET /api/market/trending failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── GET /api/market/summary ───────────────────────────────────────────────
// AI-generated insight — non-blocking, fast timeout

router.get('/summary', async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string;

    // Always get DB stats first — these never fail
    const [counts] = await query<any>(
      `SELECT
         COUNT(*) AS total,
         COUNT(*) FILTER (WHERE location ILIKE '%remote%') AS remote
       FROM job_postings WHERE is_active = true`
    );

    const topSkillRows = await query<{ skill: string; count: string }>(
      `SELECT UNNEST(skills_required) AS skill, COUNT(*) AS count
       FROM job_postings WHERE is_active = true
       GROUP BY skill ORDER BY count DESC LIMIT 6`
    );

    const topSkills = topSkillRows.map((r) => r.skill);
    const total     = parseInt(counts.total);
    const remote    = parseInt(counts.remote);
    const remotePct = total > 0 ? Math.round((remote / total) * 100) : 0;

    // Get user skills if userId provided
    let userSkills: string[] = [];
    if (userId) {
      const user = await queryOne<any>(
        'SELECT skills FROM users WHERE id = $1',
        [userId]
      );
      userSkills = user?.skills ?? [];
    }

    // Try AI summary — 20 second timeout, fallback if slow
    let aiSummary: string | null = null;

    const aiPromise = adapterGenerate(
      `You are a job market analyst. Write 3 short sentences about the tech job market.

Data:
- Total active jobs: ${total}
- Remote jobs: ${remotePct}%
- Most in-demand skills: ${topSkills.join(', ')}
${userSkills.length ? `- Candidate skills: ${userSkills.join(', ')}` : ''}

Sentence 1: Comment on the most in-demand skill with the actual number.
Sentence 2: Comment on the remote work percentage trend.
Sentence 3: Give one specific advice for job seekers right now.

Be direct. No filler words. Under 80 words total.`
    );

    const timeoutPromise = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 20000)
    );

    aiSummary = await Promise.race([aiPromise, timeoutPromise]);

    // Always return something useful even without AI
    const fallbackSummary = `${topSkills[0]} and ${topSkills[1]} are the most in-demand skills across ${total} active roles right now. ${remotePct}% of all positions offer remote work, giving candidates strong flexibility. Focus on building one strong project with ${topSkills[0]} to stand out in this market.`;

    res.json({
      total_jobs:   total,
      remote_jobs:  remote,
      remote_pct:   remotePct,
      top_skills:   topSkills,
      user_skills:  userSkills,
      ai_summary:   aiSummary ?? fallbackSummary,
      ai_generated: aiSummary !== null,
    });
  } catch (err) {
    logger.error({ err }, 'GET /api/market/summary failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── GET /api/market/scan-logs ─────────────────────────────────────────────

router.get('/scan-logs', async (_req: Request, res: Response) => {
  try {
    const rows = await query(
      `SELECT * FROM scan_logs ORDER BY scanned_at DESC LIMIT 20`
    );
    res.json(rows);
  } catch (err) {
    logger.error({ err }, 'GET /api/market/scan-logs failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─── GET /api/market/insight (kept for compatibility) ──────────────────────

router.get('/insight', async (req: Request, res: Response) => {
  res.redirect(`/api/market/summary?userId=${req.query.userId ?? ''}`);
});

export default router;