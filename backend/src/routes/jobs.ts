import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../db/pool';
import { logger } from '../config/logger';
import {
  getActiveJobs,
} from '../services/jobIngestion';
import {
  computeMatchScore,
  computeCallbackProb,
  buildCallbackFactors,
  generateAnalysis,
  generateProjects,
  generateConnections,
} from '../services/aiService';
import { UserProfile, JobPosting } from '../config/types';

const router = Router();

/* ── GET /api/jobs ────────────────────────────────────────────────────────────
   Returns active jobs ranked by match score for a given user.
   Query params:
     userId   – UUID (required)
     limit    – number of results (default 100)
     minScore – only return jobs above this match % (default 0)
     source   – filter by source (optional)
     location – filter by location fragment (optional)
     remote   – "true" to only return remote (optional)
────────────────────────────────────────────────────────────────────────────── */
router.get('/', async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string;
    if (!userId) return res.status(400).json({ error: 'userId is required' });

    const user = await queryOne<UserProfile>(
      'SELECT * FROM users WHERE id = $1',
      [userId]
    );
    if (!user) return res.status(404).json({ error: 'User not found' });

    const limit = Math.min(parseInt(req.query.limit as string) || 100, 200);
    const minScore = parseInt(req.query.minScore as string) || 0;
    const sourceFilter = req.query.source as string | undefined;
    const remoteOnly = req.query.remote === 'true';

    let sql = `SELECT jp.*, ja.match_score, ja.callback_prob, ja.ai_analysis,
                      ja.ai_projects, ja.ai_connections, ja.callback_factors
               FROM job_postings jp
               LEFT JOIN job_analyses ja ON ja.job_id = jp.id AND ja.user_id = $1
               WHERE jp.is_active = true`;
    const params: unknown[] = [userId];
    let p = 2;

    if (sourceFilter) { sql += ` AND jp.source = $${p++}`; params.push(sourceFilter); }
    if (remoteOnly)   { sql += ` AND jp.location ILIKE '%remote%'`; }

    sql += ` ORDER BY COALESCE(ja.match_score, 0) DESC, jp.fetched_at DESC LIMIT $${p}`;
    params.push(limit);

    let jobs = await query<JobPosting & {
      match_score: number | null;
      callback_prob: number | null;
    }>(sql, params);

    // For jobs without a stored analysis, compute scores on the fly
    const enriched = jobs.map((j) => ({
      ...j,
      match_score:   j.match_score   ?? computeMatchScore(j, user),
      callback_prob: j.callback_prob ?? computeCallbackProb(j, user),
    })).filter((j) => j.match_score >= minScore)
       .sort((a, b) => b.match_score - a.match_score);

    res.json({ jobs: enriched, total: enriched.length });
  } catch (err) {
    logger.error({ err }, 'GET /api/jobs failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

/* ── GET /api/jobs/:id ────────────────────────────────────────────────────────
   Returns a single job with full analysis for a user.
────────────────────────────────────────────────────────────────────────────── */
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const userId = req.query.userId as string;
    if (!userId) return res.status(400).json({ error: 'userId is required' });

    const job = await queryOne<JobPosting>('SELECT * FROM job_postings WHERE id = $1', [id]);
    if (!job) return res.status(404).json({ error: 'Job not found' });

    const analysis = await queryOne(
      'SELECT * FROM job_analyses WHERE job_id = $1 AND user_id = $2',
      [id, userId]
    );

    const user = await queryOne<UserProfile>('SELECT * FROM users WHERE id = $1', [userId]);
    if (!user) return res.status(404).json({ error: 'User not found' });

    res.json({
      ...job,
      match_score:   (analysis as any)?.match_score   ?? computeMatchScore(job, user),
      callback_prob: (analysis as any)?.callback_prob ?? computeCallbackProb(job, user),
      ai_analysis:   (analysis as any)?.ai_analysis   ?? null,
      ai_projects:   (analysis as any)?.ai_projects   ?? null,
      ai_connections:(analysis as any)?.ai_connections?? null,
      callback_factors:(analysis as any)?.callback_factors ?? buildCallbackFactors(job, user),
    });
  } catch (err) {
    logger.error({ err }, 'GET /api/jobs/:id failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

/* ── POST /api/jobs/:id/analyse ──────────────────────────────────────────────
   Generates (or regenerates) full AI analysis for a job+user pair.
   Body: { userId, type?: 'analysis' | 'projects' | 'connections' | 'all' }
────────────────────────────────────────────────────────────────────────────── */
const AnalyseBody = z.object({
  userId: z.string().uuid(),
  type: z.enum(['analysis', 'projects', 'connections', 'all']).default('all'),
  force: z.boolean().default(false),
});

router.post('/:id/analyse', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const parsed = AnalyseBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const { userId, type, force } = parsed.data;

    const [job, user] = await Promise.all([
      queryOne<JobPosting>('SELECT * FROM job_postings WHERE id = $1', [id]),
      queryOne<UserProfile>('SELECT * FROM users WHERE id = $1', [userId]),
    ]);
    if (!job)  return res.status(404).json({ error: 'Job not found' });
    if (!user) return res.status(404).json({ error: 'User not found' });

    // Load existing analysis
    let existing = await queryOne<Record<string, unknown>>(
      'SELECT * FROM job_analyses WHERE job_id = $1 AND user_id = $2',
      [id, userId]
    );

    const matchScore   = computeMatchScore(job, user);
    const callbackProb = computeCallbackProb(job, user);
    const factors      = buildCallbackFactors(job, user);

    const needAnalysis   = type === 'all' || type === 'analysis';
    const needProjects   = type === 'all' || type === 'projects';
    const needConnections= type === 'all' || type === 'connections';

    // Run AI calls in parallel (only for missing/forced fields)
    const [aiAnalysis, aiProjects, aiConnections] = await Promise.all([
      needAnalysis   && (force || !existing?.ai_analysis)   ? generateAnalysis(job, user)    : Promise.resolve(existing?.ai_analysis   as string | undefined),
      needProjects   && (force || !existing?.ai_projects)   ? generateProjects(job, user)    : Promise.resolve(existing?.ai_projects   as unknown),
      needConnections&& (force || !existing?.ai_connections)? generateConnections(job)        : Promise.resolve(existing?.ai_connections as unknown),
    ]);

    // Upsert into job_analyses
    const upserted = await queryOne<Record<string, unknown>>(
      `INSERT INTO job_analyses
         (job_id, user_id, match_score, callback_prob, ai_analysis, ai_projects,
          ai_connections, callback_factors)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       ON CONFLICT (job_id, user_id) DO UPDATE SET
         match_score      = EXCLUDED.match_score,
         callback_prob    = EXCLUDED.callback_prob,
         ai_analysis      = COALESCE(EXCLUDED.ai_analysis,      job_analyses.ai_analysis),
         ai_projects      = COALESCE(EXCLUDED.ai_projects,      job_analyses.ai_projects),
         ai_connections   = COALESCE(EXCLUDED.ai_connections,   job_analyses.ai_connections),
         callback_factors = EXCLUDED.callback_factors,
         updated_at       = now()
       RETURNING *`,
      [
        id, userId, matchScore, callbackProb,
        aiAnalysis ?? null,
        aiProjects ? JSON.stringify(aiProjects) : null,
        aiConnections ? JSON.stringify(aiConnections) : null,
        JSON.stringify(factors),
      ]
    );

    res.json(upserted);
  } catch (err) {
    logger.error({ err }, 'POST /api/jobs/:id/analyse failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

/* ── PATCH /api/jobs/:id/status ──────────────────────────────────────────────
   Save / apply / track a job for a user.
   Body: { userId, status: 'saved' | 'applied' | 'interviewing' | 'rejected' | 'offer' }
────────────────────────────────────────────────────────────────────────────── */
const StatusBody = z.object({
  userId: z.string().uuid(),
  status: z.enum(['saved', 'applied', 'interviewing', 'rejected', 'offer']),
  notes: z.string().optional(),
});

router.patch('/:id/status', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const parsed = StatusBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const { userId, status, notes } = parsed.data;

    const result = await queryOne(
      `INSERT INTO user_jobs (user_id, job_id, status, applied_at, notes)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id, job_id) DO UPDATE SET
         status     = EXCLUDED.status,
         applied_at = CASE WHEN EXCLUDED.status = 'applied' THEN now() ELSE user_jobs.applied_at END,
         notes      = COALESCE(EXCLUDED.notes, user_jobs.notes)
       RETURNING *`,
      [userId, id, status, status === 'applied' ? new Date() : null, notes ?? null]
    );

    res.json(result);
  } catch (err) {
    logger.error({ err }, 'PATCH /api/jobs/:id/status failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;
