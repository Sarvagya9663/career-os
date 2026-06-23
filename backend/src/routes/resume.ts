import { Router, Request, Response } from 'express';
import multer from 'multer';
import { query, queryOne } from '../db/pool';
import { logger } from '../config/logger';
import { extractTextFromPDF, parseResumeText } from '../services/resumeParser';
import { scoreResume, scoreMarketFit } from '../services/resumeScorer';
import { generateResumeAISummary, generateJobMatchAnalysis } from '../services/resumeAI';
import { ResumeData } from '../config/types';

const router = Router();

// Multer config — memory storage, 5MB limit, PDF only
const upload = multer({
  storage: multer.memoryStorage(),
  limits:  { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype === 'application/pdf') {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are accepted'));
    }
  },
});

// ─── Helper: get market skills from DB ─────────────────────────────────────

async function getMarketSkills(): Promise<Record<string, number>> {
  try {
    const rows = await query<{ skill: string; count: string }>(
      `SELECT UNNEST(skills_required) AS skill, COUNT(*) AS count
       FROM job_postings WHERE is_active = true
       GROUP BY skill ORDER BY count DESC LIMIT 30`
    );
    const total  = rows.reduce((s, r) => s + parseInt(r.count), 0);
    const result: Record<string, number> = {};
    for (const r of rows) {
      result[r.skill] = Math.round((parseInt(r.count) / Math.max(total, 1)) * 100);
    }
    return result;
  } catch {
    return {};
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/resume/upload?userId=
// Main upload endpoint — parses, scores, stores, returns analysis
// ─────────────────────────────────────────────────────────────────────────────

router.post('/upload', upload.single('resume'), async (req: Request, res: Response) => {
  const userId = req.query.userId as string;

  if (!userId)   return res.status(400).json({ error: 'userId query param required' });
  if (!req.file) return res.status(400).json({ error: 'No file uploaded — send as multipart/form-data with field name "resume"' });

  logger.info({ userId, fileName: req.file.originalname, size: req.file.size }, 'Resume upload started');

  // Create a pending analysis record first
  const [pendingRecord] = await query<{ id: string }>(
    `INSERT INTO resume_analyses
       (user_id, file_name, file_size_bytes, status)
     VALUES ($1, $2, $3, 'processing')
     RETURNING id`,
    [userId, req.file.originalname, req.file.size]
  );

  const analysisId = pendingRecord?.id;
  if (!analysisId) return res.status(500).json({ error: 'Failed to create analysis record' });

  try {
    // STEP 1: Extract text from PDF
    const rawText = await extractTextFromPDF(req.file.buffer);

    // STEP 2: Parse structured data from text
    const parsed: ResumeData = parseResumeText(rawText);

    // STEP 3: Get market skill demand for scoring
    const marketSkills = await getMarketSkills();

    // STEP 4: Score the resume
    const { scores, strengths, weaknesses, missing, improvements } =
      scoreResume(parsed, marketSkills);

    // STEP 5: Generate AI summary (non-blocking — has fallback)
    const { summary, ai_generated } = await generateResumeAISummary(
      parsed,
      scores,
      undefined
    );

    // STEP 6: Find top matching jobs from scored feed
    const topJobs = await query<{ job_id: string }>(
      `SELECT js.job_id
       FROM job_scores js
       WHERE js.user_id = $1
         AND js.match_score >= 50
       ORDER BY js.total_score DESC
       LIMIT 5`,
      [userId]
    );
    const topJobIds = topJobs.map(j => j.job_id);

    // STEP 7: Compute market alignment per domain
    const domainRows = await query<any>(
      `SELECT COALESCE(domain, 'other') AS domain, COUNT(*) AS count
       FROM job_postings WHERE is_active = true
       GROUP BY domain ORDER BY count DESC LIMIT 8`
    );
    const marketAlignment: Record<string, any> = {};
    for (const d of domainRows) {
      marketAlignment[d.domain] = {
        total_jobs: parseInt(d.count),
        your_fit:   scores.market_fit_score,
      };
    }

    // STEP 8: Update analysis record to complete
    await query(
      `UPDATE resume_analyses SET
         raw_text           = $1,
         extracted_skills   = $2,
         experience_years   = $3,
         education          = $4,
         job_titles         = $5,
         projects           = $6,
         certifications     = $7,
         summary            = $8,
         overall_score      = $9,
         market_fit_score   = $10,
         completeness_score = $11,
         keyword_score      = $12,
         strengths          = $13,
         weaknesses         = $14,
         missing_skills     = $15,
         improvements       = $16,
         ai_summary         = $17,
         ai_generated       = $18,
         market_alignment   = $19,
         top_matching_jobs  = $20,
         status             = 'complete'
       WHERE id = $21`,
      [
        rawText.slice(0, 10000),    // limit stored text to 10KB
        parsed.extracted_skills,
        parsed.experience_years,
        parsed.education,
        parsed.job_titles,
        parsed.projects,
        parsed.certifications,
        parsed.summary,
        scores.overall_score,
        scores.market_fit_score,
        scores.completeness_score,
        scores.keyword_score,
        strengths,
        weaknesses,
        missing,
        improvements,
        summary,
        ai_generated,
        JSON.stringify(marketAlignment),
        topJobIds,
        analysisId,
      ]
    );

    // STEP 9: Update user profile with resume data
    await query(
      `UPDATE users SET
         resume_text        = $1,
         resume_skills      = $2,
         resume_experience  = $3,
         resume_education   = $4,
         resume_job_titles  = $5,
         resume_projects    = $6,
         resume_certifications = $7,
         resume_summary     = $8,
         resume_score       = $9,
         resume_uploaded_at = now(),
         resume_file_name   = $10,
         skills = CASE
           WHEN array_length(skills, 1) IS NULL OR array_length(skills, 1) < 3
           THEN $2
           ELSE skills
         END
       WHERE id = $11`,
      [
        rawText.slice(0, 10000),
        parsed.extracted_skills,
        parsed.experience_years,
        parsed.education,
        parsed.job_titles,
        parsed.projects,
        parsed.certifications,
        parsed.summary,
        scores.overall_score,
        req.file.originalname,
        userId,
      ]
    );

    logger.info({ userId, analysisId, score: scores.overall_score }, 'Resume upload complete');

    res.status(201).json({
      message:          'Resume uploaded and analysed successfully',
      analysis_id:      analysisId,
      extracted_skills: parsed.extracted_skills,
      experience_years: parsed.experience_years,
      job_titles:       parsed.job_titles,
      education:        parsed.education,
      projects:         parsed.projects,
      certifications:   parsed.certifications,
      summary:          parsed.summary,
      ai_summary:       summary,
      ai_generated,
      scores,
      strengths,
      weaknesses,
      missing_skills:   missing,
      improvements,
    });

  } catch (err: any) {
    logger.error({ err: err.message, userId, analysisId }, 'Resume upload failed');

    // Mark analysis as failed
    if (analysisId) {
      await query(
        `UPDATE resume_analyses SET status = 'error', error_message = $1 WHERE id = $2`,
        [err.message, analysisId]
      ).catch(() => {});
    }

    if (err.message.includes('Could not read PDF')) {
      return res.status(422).json({
        error: 'Could not extract text from this PDF. Make sure it is a text-based PDF (not a scanned image). Try copy-pasting text from it — if you cannot, it is likely a scanned document.',
      });
    }

    res.status(500).json({ error: 'Resume processing failed. Please try again.' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/resume/latest?userId=
// Returns the most recent analysis for a user
// ─────────────────────────────────────────────────────────────────────────────

router.get('/latest', async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string;
    if (!userId) return res.status(400).json({ error: 'userId required' });

    const analysis = await queryOne<any>(
      `SELECT * FROM resume_analyses
       WHERE user_id = $1 AND status = 'complete'
       ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );

    if (!analysis) {
      return res.status(404).json({ error: 'No resume analysis found. Upload a resume first.' });
    }

    res.json(analysis);
  } catch (err) {
    logger.error({ err }, 'GET /api/resume/latest failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/resume/history?userId=
// Returns all analysis records for a user
// ─────────────────────────────────────────────────────────────────────────────

router.get('/history', async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string;
    if (!userId) return res.status(400).json({ error: 'userId required' });

    const rows = await query(
      `SELECT id, file_name, overall_score, market_fit_score,
              created_at, status, array_length(extracted_skills, 1) as skill_count
       FROM resume_analyses
       WHERE user_id = $1
       ORDER BY created_at DESC`,
      [userId]
    );

    res.json(rows);
  } catch (err) {
    logger.error({ err }, 'GET /api/resume/history failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// POST /api/resume/match-job?userId=
// Compare resume against a specific job and get tailored suggestions
// ─────────────────────────────────────────────────────────────────────────────

router.post('/match-job', async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string;
    const { job_id } = req.body;

    if (!userId) return res.status(400).json({ error: 'userId required' });
    if (!job_id)  return res.status(400).json({ error: 'job_id required in request body' });

    const [user, job] = await Promise.all([
      queryOne<any>('SELECT * FROM users WHERE id = $1', [userId]),
      queryOne<any>('SELECT * FROM job_postings WHERE id = $1', [job_id]),
    ]);

    if (!user) return res.status(404).json({ error: 'User not found' });
    if (!job)  return res.status(404).json({ error: 'Job not found' });
    if (!user.resume_text) {
      return res.status(400).json({
        error: 'No resume uploaded yet. Upload your resume first at POST /api/resume/upload',
      });
    }

    // Check if we already have a cached match for this job
    const analysis = await queryOne<any>(
      `SELECT id FROM resume_analyses
       WHERE user_id = $1 AND status = 'complete'
       ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );

    if (analysis) {
      const existing = await queryOne<any>(
        `SELECT * FROM resume_job_matches
         WHERE resume_analysis_id = $1 AND job_id = $2`,
        [analysis.id, job_id]
      );
      if (existing) {
        logger.info({ userId, job_id }, 'Returning cached job match');
        return res.json({ ...existing, cached: true });
      }
    }

    // Generate fresh analysis
    const result = await generateJobMatchAnalysis(
      user.resume_text,
      job.title,
      job.company,
      job.skills_required ?? [],
      user.skills ?? []
    );

    // Cache it if we have an analysis record
    let savedMatch = null;
    if (analysis) {
      [savedMatch] = await query<any>(
        `INSERT INTO resume_job_matches
           (resume_analysis_id, user_id, job_id,
            match_score, match_keywords, missing_keywords,
            suggestions, rewrite_tips, ai_generated)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (resume_analysis_id, job_id) DO UPDATE SET
           match_score      = EXCLUDED.match_score,
           match_keywords   = EXCLUDED.match_keywords,
           missing_keywords = EXCLUDED.missing_keywords,
           suggestions      = EXCLUDED.suggestions,
           rewrite_tips     = EXCLUDED.rewrite_tips,
           ai_generated     = EXCLUDED.ai_generated
         RETURNING *`,
        [
          analysis.id,
          userId,
          job_id,
          result.match_keywords.length > 0
            ? Math.round((result.match_keywords.length /
                Math.max(job.skills_required?.length ?? 1, 1)) * 100)
            : 0,
          result.match_keywords,
          result.missing_keywords,
          result.suggestions,
          result.rewrite_tips,
          result.ai_generated,
        ]
      );
    }

    res.json({
      job_title:        job.title,
      company:          job.company,
      match_score:      savedMatch?.match_score ?? 0,
      match_keywords:   result.match_keywords,
      missing_keywords: result.missing_keywords,
      suggestions:      result.suggestions,
      rewrite_tips:     result.rewrite_tips,
      ai_generated:     result.ai_generated,
      cached:           false,
    });

  } catch (err: any) {
    logger.error({ err: err.message }, 'POST /api/resume/match-job failed');
    res.status(500).json({ error: 'Resume job match analysis failed' });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// GET /api/resume/score?userId=
// Quick score summary without full analysis object
// ─────────────────────────────────────────────────────────────────────────────

router.get('/score', async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string;
    if (!userId) return res.status(400).json({ error: 'userId required' });

    const user = await queryOne<any>(
      `SELECT resume_score, resume_uploaded_at, resume_file_name,
              array_length(resume_skills, 1) AS skill_count
       FROM users WHERE id = $1`,
      [userId]
    );

    if (!user || !user.resume_uploaded_at) {
      return res.status(404).json({ error: 'No resume uploaded' });
    }

    res.json({
      score:         user.resume_score,
      skill_count:   user.skill_count ?? 0,
      uploaded_at:   user.resume_uploaded_at,
      file_name:     user.resume_file_name,
    });
  } catch (err) {
    logger.error({ err }, 'GET /api/resume/score failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});


// POST /api/resume/reanalyse?userId=
// Re-runs scoring with latest market data — no re-upload needed
router.post('/reanalyse', async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string;
    if (!userId) return res.status(400).json({ error: 'userId required' });

    const user = await queryOne<any>('SELECT * FROM users WHERE id = $1', [userId]);
    if (!user?.resume_text) {
      return res.status(400).json({ error: 'No resume found — upload first' });
    }

    // Re-parse from stored text
    const { parseResumeText }  = await import('../services/resumeParser');
    const { scoreResume }      = await import('../services/resumeScorer');
    const { generateResumeAISummary } = await import('../services/resumeAI');

    const parsed  = parseResumeText(user.resume_text);
    const market  = await getMarketSkills();
    const { scores, strengths, weaknesses, missing, improvements } =
      scoreResume(parsed, market);
    const { summary, ai_generated } =
      await generateResumeAISummary(parsed, scores);

    await query(
      `UPDATE resume_analyses SET
         extracted_skills   = $1,
         overall_score      = $2,
         market_fit_score   = $3,
         completeness_score = $4,
         keyword_score      = $5,
         strengths          = $6,
         weaknesses         = $7,
         missing_skills     = $8,
         improvements       = $9,
         ai_summary         = $10,
         ai_generated       = $11,
         updated_at         = now()
       WHERE user_id = $12 AND status = 'complete'`,
      [
        parsed.extracted_skills,
        scores.overall_score, scores.market_fit_score,
        scores.completeness_score, scores.keyword_score,
        strengths, weaknesses, missing, improvements,
        summary, ai_generated, userId,
      ]
    );

    await query(
      `UPDATE users SET resume_score = $1 WHERE id = $2`,
      [scores.overall_score, userId]
    );

    res.json({ message: 'Re-analysis complete', scores, strengths, weaknesses,
      missing_skills: missing, improvements, ai_summary: summary });
  } catch (err: any) {
    logger.error({ err: err.message }, 'Reanalyse failed');
    res.status(500).json({ error: 'Re-analysis failed' });
  }
});

// GET /api/resume/market-comparison?userId=
// Returns resume skills vs market demand in one payload for charts
router.get('/market-comparison', async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string;
    if (!userId) return res.status(400).json({ error: 'userId required' });

    const [user, analysis] = await Promise.all([
      queryOne<any>('SELECT resume_skills FROM users WHERE id = $1', [userId]),
      queryOne<any>(
        `SELECT missing_skills, strengths, market_fit_score, overall_score
         FROM resume_analyses WHERE user_id = $1 AND status = 'complete'
         ORDER BY created_at DESC LIMIT 1`,
        [userId]
      ),
    ]);

    if (!user?.resume_skills?.length) {
      return res.status(404).json({ error: 'No resume data found' });
    }

    const marketSkills = await getMarketSkills();

    // Build comparison: for each market skill, does user have it?
    const comparison = Object.entries(marketSkills)
      .slice(0, 20)
      .map(([skill, demandPct]) => {
        const userHas = (user.resume_skills as string[]).some(s =>
          s.toLowerCase().includes(skill.toLowerCase()) ||
          skill.toLowerCase().includes(s.toLowerCase())
        );
        return { skill, demand_pct: demandPct, user_has: userHas };
      })
      .sort((a, b) => b.demand_pct - a.demand_pct);

    res.json({
      comparison,
      resume_skills:    user.resume_skills,
      missing_skills:   analysis?.missing_skills ?? [],
      market_fit_score: analysis?.market_fit_score ?? 0,
      overall_score:    analysis?.overall_score ?? 0,
    });
  } catch (err: any) {
    logger.error({ err: err.message }, 'Market comparison failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/resume?userId=
router.delete('/', async (req: Request, res: Response) => {
  try {
    const userId = req.query.userId as string;
    if (!userId) return res.status(400).json({ error: 'userId required' });

    await query(`DELETE FROM resume_analyses WHERE user_id = $1`, [userId]);
    await query(
      `UPDATE users SET
         resume_text = NULL, resume_raw_text = NULL,
         resume_skills = '{}', resume_experience = 0,
         resume_education = '{}', resume_job_titles = '{}',
         resume_projects = '{}', resume_certifications = '{}',
         resume_summary = NULL, resume_uploaded_at = NULL,
         resume_file_name = NULL, resume_score = 0
       WHERE id = $1`,
      [userId]
    );

    res.json({ message: 'Resume deleted successfully' });
  } catch (err: any) {
    logger.error({ err: err.message }, 'Resume delete failed');
    res.status(500).json({ error: 'Delete failed' });
  }
});

export default router;