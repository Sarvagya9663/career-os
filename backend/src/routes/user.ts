import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { query, queryOne } from '../db/pool';
import { logger } from '../config/logger';
import { UserProfile } from '../config/types';

const router = Router();

/* ── GET /api/user/:id ───────────────────────────────────────────────────────*/
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const user = await queryOne<UserProfile>(
      'SELECT * FROM users WHERE id = $1',
      [req.params.id]
    );
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    logger.error({ err }, 'GET /api/user/:id failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

/* ── GET /api/user/default ───────────────────────────────────────────────────
   Convenience: returns the first user (single-user mode for this project)
────────────────────────────────────────────────────────────────────────────── */
router.get('/default/profile', async (_req: Request, res: Response) => {
  try {
    const user = await queryOne<UserProfile>(
      'SELECT * FROM users ORDER BY created_at ASC LIMIT 1'
    );
    if (!user) return res.status(404).json({ error: 'No users found — run db:seed' });
    res.json(user);
  } catch (err) {
    logger.error({ err }, 'GET /api/user/default failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

/* ── POST /api/user ──────────────────────────────────────────────────────────
   Create a new user profile.
────────────────────────────────────────────────────────────────────────────── */
const CreateUserBody = z.object({
  name:          z.string().min(1).max(100),
  email:         z.string().email().optional(),
  role:          z.string().min(1).max(120),
  experience:    z.number().int().min(0).max(40),
  skills:        z.array(z.string()).min(1).max(20),
  location:      z.string().min(1).max(120),
  salary_expect: z.string().optional(),
  github_url:    z.string().url().optional().or(z.literal('')),
});

router.post('/', async (req: Request, res: Response) => {
  try {
    const parsed = CreateUserBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
    const d = parsed.data;

    const score = computeProfileScore(d.skills, d.github_url);

    const user = await queryOne<UserProfile>(
      `INSERT INTO users (name, email, role, experience, skills, location, salary_expect, github_url, profile_score)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       RETURNING *`,
      [d.name, d.email ?? null, d.role, d.experience, d.skills, d.location, d.salary_expect ?? null, d.github_url || null, score]
    );

    res.status(201).json(user);
  } catch (err) {
    logger.error({ err }, 'POST /api/user failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

/* ── PATCH /api/user/:id ─────────────────────────────────────────────────────
   Partial update of user profile — re-calculates profile_score.
────────────────────────────────────────────────────────────────────────────── */
const UpdateUserBody = z.object({
  name:          z.string().min(1).max(100).optional(),
  email:         z.string().email().optional(),
  role:          z.string().min(1).max(120).optional(),
  experience:    z.number().int().min(0).max(40).optional(),
  skills:        z.array(z.string()).min(1).max(20).optional(),
  location:      z.string().min(1).max(120).optional(),
  salary_expect: z.string().optional(),
  github_url:    z.string().optional(),
});

router.patch('/:id', async (req: Request, res: Response) => {
  try {
    const parsed = UpdateUserBody.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

    const existing = await queryOne<UserProfile>('SELECT * FROM users WHERE id = $1', [req.params.id]);
    if (!existing) return res.status(404).json({ error: 'User not found' });

    const merged = { ...existing, ...parsed.data };
    const score  = computeProfileScore(merged.skills, merged.github_url);

    const updated = await queryOne<UserProfile>(
      `UPDATE users SET
         name          = $1,
         email         = $2,
         role          = $3,
         experience    = $4,
         skills        = $5,
         location      = $6,
         salary_expect = $7,
         github_url    = $8,
         profile_score = $9,
         updated_at    = now()
       WHERE id = $10
       RETURNING *`,
      [
        merged.name, merged.email ?? null, merged.role, merged.experience,
        merged.skills, merged.location, merged.salary_expect ?? null,
        merged.github_url ?? null, score, req.params.id,
      ]
    );

    res.json(updated);
  } catch (err) {
    logger.error({ err }, 'PATCH /api/user/:id failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

/* ── GET /api/user/:id/tracked-jobs ─────────────────────────────────────────
   Returns all jobs the user has saved/applied to with their status.
────────────────────────────────────────────────────────────────────────────── */
router.get('/:id/tracked-jobs', async (req: Request, res: Response) => {
  try {
    const rows = await query(
      `SELECT uj.status, uj.saved_at, uj.applied_at, uj.notes,
              jp.*,
              ja.match_score, ja.callback_prob
       FROM user_jobs uj
       JOIN job_postings jp ON jp.id = uj.job_id
       LEFT JOIN job_analyses ja ON ja.job_id = jp.id AND ja.user_id = uj.user_id
       WHERE uj.user_id = $1
       ORDER BY uj.saved_at DESC`,
      [req.params.id]
    );
    res.json(rows);
  } catch (err) {
    logger.error({ err }, 'GET /api/user/:id/tracked-jobs failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

/* ─── helpers ─────────────────────────────────────────────────────────────── */
function computeProfileScore(skills: string[], github?: string | null): number {
  let s = 40;
  s += Math.min(skills.length * 5, 30);  // up to 30 pts for skills
  if (github) s += 15;                    // GitHub presence
  if (skills.length >= 5) s += 10;        // breadth bonus
  if (skills.length >= 8) s += 5;         // depth bonus
  return Math.min(100, s);
}

export default router;
