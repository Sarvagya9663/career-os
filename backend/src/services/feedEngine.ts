import { query, queryOne } from '../db/pool';
import { logger } from '../config/logger';
import {
  JobPosting,
  UserProfile,
  ScoredJob,
  ScoreBreakdown,
  WhyMatch,
} from '../config/types';

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 1 — Skill matching utilities
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Normalise a skill string for comparison.
 * "Node.js" → "nodejs", "react js" → "reactjs"
 */
function normaliseSkill(s: string): string {
  return s.toLowerCase().replace(/[\s.\-_]/g, '');
}

/**
 * Returns the number of job skills the user matches.
 * Uses fuzzy matching — "postgres" matches "postgresql", "node" matches "nodejs"
 */
function countSkillMatches(
  userSkills:  string[],
  jobSkills:   string[]
): { matched: string[]; missing: string[] } {
  const userNorm = userSkills.map(normaliseSkill);

  const matched: string[] = [];
  const missing: string[] = [];

  for (const js of jobSkills) {
    const jsNorm = normaliseSkill(js);
    const hit    = userNorm.some(
      (u) => u.includes(jsNorm) || jsNorm.includes(u) || levenshteinClose(u, jsNorm)
    );
    if (hit) matched.push(js);
    else     missing.push(js);
  }

  return { matched, missing };
}

/**
 * Very lightweight edit-distance check.
 * Returns true if strings differ by at most 2 characters — catches typos
 * like "postgre" vs "postgres", "kuberntes" vs "kubernetes"
 */
function levenshteinClose(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 3) return false;
  if (a.length < 3 || b.length < 3)      return false;
  let diff = 0;
  const short = a.length <= b.length ? a : b;
  const long  = a.length <= b.length ? b : a;
  for (let i = 0; i < short.length; i++) {
    if (short[i] !== long[i]) diff++;
    if (diff > 2) return false;
  }
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 2 — Individual scoring factors
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Base match score — pure skill overlap percentage.
 * Range: 0–100
 */
function scoreSkillOverlap(matched: number, total: number): number {
  if (total === 0) return 50;
  return Math.round((matched / total) * 100);
}

/**
 * Skill depth bonus — rewards matching MORE skills, not just any.
 * Matching 5/6 skills is much better than 2/6.
 * Range: 0–20
 */
function scoreSkillBonus(matched: number, total: number): number {
  if (total === 0) return 0;
  const ratio = matched / total;
  if (ratio >= 0.9) return 20;
  if (ratio >= 0.7) return 14;
  if (ratio >= 0.5) return 8;
  if (ratio >= 0.3) return 3;
  return 0;
}

/**
 * Recency bonus — fresher jobs score higher.
 * A job posted 2 hours ago is dramatically more valuable than one from 3 weeks ago.
 * Range: 0–25
 */
function scoreRecency(fetchedAt: string): number {
  const hoursOld = (Date.now() - new Date(fetchedAt).getTime()) / 3_600_000;
  if (hoursOld <= 6)   return 25;
  if (hoursOld <= 12)  return 22;
  if (hoursOld <= 24)  return 18;
  if (hoursOld <= 48)  return 13;
  if (hoursOld <= 72)  return 8;
  if (hoursOld <= 168) return 4;   // 1 week
  if (hoursOld <= 336) return 2;   // 2 weeks
  return 0;
}

/**
 * Remote bonus — if user prefers remote and job is remote.
 * Range: 0–12
 */
function scoreRemote(job: JobPosting, user: UserProfile): number {
  const userWantsRemote = user.location.toLowerCase().includes('remote');
  const jobIsRemote     = job.location.toLowerCase().includes('remote');
  if (userWantsRemote && jobIsRemote) return 12;
  if (!userWantsRemote && !jobIsRemote) return 4; // small bonus for matching preference
  return 0;
}

/**
 * Title relevance bonus — rewards jobs whose title closely matches
 * the user's target role.
 * Range: 0–15
 */
function scoreTitleRelevance(jobTitle: string, userRole: string): number {
  const jt = jobTitle.toLowerCase();
  const ur = userRole.toLowerCase();

  // Extract role keywords — ignore levels like senior/junior/lead
  const levels = /\b(senior|junior|lead|staff|principal|associate|mid|entry)\b/gi;
  const jClean = jt.replace(levels, '').trim();
  const uClean = ur.replace(levels, '').trim();

  // Exact cleaned match
  if (jClean === uClean) return 15;

  // Substantial overlap — split into words and count matches
  const jWords = jClean.split(/\s+/).filter((w) => w.length > 2);
  const uWords = uClean.split(/\s+/).filter((w) => w.length > 2);
  const overlap = jWords.filter((w) => uWords.some((u) => u.includes(w) || w.includes(u)));

  if (overlap.length >= 2) return 10;
  if (overlap.length === 1) return 5;
  return 0;
}

/**
 * Company hiring activity bonus — companies that are actively posting
 * multiple jobs are in hiring mode. Worth prioritising.
 * Range: 0–10
 */
function scoreCompanyActivity(
  company:      string,
  companyStats: Record<string, { active: number; hiring_score: number }>
): number {
  const stats = companyStats[company];
  if (!stats) return 0;
  if (stats.hiring_score >= 80) return 10;
  if (stats.hiring_score >= 60) return 7;
  if (stats.hiring_score >= 40) return 4;
  return 1;
}

/**
 * Experience fit bonus — rewards roles that match the user's seniority.
 * Avoids recommending director roles to a 1-year developer or internships
 * to a 7-year engineer.
 * Range: 0–10
 */
function scoreExperienceFit(jobTitle: string, userExp: number): number {
  const t = jobTitle.toLowerCase();

  const isSenior    = /senior|lead|staff|principal|architect|head/.test(t);
  const isJunior    = /junior|associate|entry|graduate|intern/.test(t);
  const isManager   = /manager|director|vp |head of/.test(t);

  if (isManager   && userExp >= 8) return 10;
  if (isManager   && userExp < 5)  return 0;
  if (isSenior    && userExp >= 4) return 10;
  if (isSenior    && userExp < 2)  return 2;
  if (isJunior    && userExp <= 2) return 10;
  if (isJunior    && userExp > 4)  return 2;
  // Mid-level (no qualifier) — best for 2–5 year range
  if (!isSenior && !isJunior && !isManager) {
    if (userExp >= 2 && userExp <= 6) return 8;
    return 5;
  }
  return 5;
}

/**
 * Age penalty — old jobs hurt score significantly.
 * A job from 3 weeks ago is likely already filled.
 * Range: 0 to -30 (negative)
 */
function penaliseAge(fetchedAt: string): number {
  const hoursOld = (Date.now() - new Date(fetchedAt).getTime()) / 3_600_000;
  if (hoursOld <= 24)  return 0;
  if (hoursOld <= 72)  return -5;
  if (hoursOld <= 168) return -12;  // 1 week
  if (hoursOld <= 336) return -20;  // 2 weeks
  return -30;
}

/**
 * Low overlap penalty — jobs where user matches fewer than 2 skills
 * should rank near the bottom regardless of other signals.
 * Range: 0 to -25 (negative)
 */
function penaliseLowOverlap(matched: number, total: number): number {
  if (total === 0) return 0;
  if (matched === 0) return -25;
  if (matched === 1 && total >= 4) return -15;
  if (matched <= 1 && total >= 6) return -20;
  return 0;
}

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 3 — Callback probability
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Multi-factor callback probability estimate.
 * This is an educated estimate based on research into recruiter patterns.
 * Range: 5–92
 */
function computeCallbackProb(
  job:       JobPosting,
  user:      UserProfile,
  matched:   number,
  total:     number,
  hoursOld:  number
): number {
  let prob = 0;

  // Skill overlap — strongest signal (40% weight)
  const overlapPct = total > 0 ? matched / total : 0.5;
  prob += overlapPct * 40;

  // Experience fit (20% weight)
  const expFit = scoreExperienceFit(job.title, user.experience) / 10;
  prob += expFit * 20;

  // Recency — applying early dramatically improves callback (25% weight)
  if (hoursOld <= 6)   prob += 25;
  else if (hoursOld <= 24)  prob += 20;
  else if (hoursOld <= 72)  prob += 12;
  else if (hoursOld <= 168) prob += 6;
  else                      prob += 2;

  // Location match (10% weight)
  const wantsRemote = user.location.toLowerCase().includes('remote');
  const isRemote    = job.location.toLowerCase().includes('remote');
  if (wantsRemote && isRemote)   prob += 10;
  else if (!wantsRemote && !isRemote) prob += 7;
  else                                prob += 3;

  // Profile completeness (5% weight)
  if (user.github_url)          prob += 3;
  if (user.skills.length >= 6)  prob += 2;

  return Math.min(92, Math.max(5, Math.round(prob)));
}

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 4 — Why Match explanation
// ─────────────────────────────────────────────────────────────────────────────

function buildWhyMatch(
  job:          JobPosting,
  user:         UserProfile,
  matched:      string[],
  missing:      string[],
  hoursOld:     number,
  totalScore:   number
): WhyMatch {
  const reasons:  string[] = [];
  const warnings: string[] = [];

  // Skill reasons
  if (matched.length > 0 && job.skills_required.length > 0) {
    const pct = Math.round((matched.length / job.skills_required.length) * 100);
    reasons.push(`${matched.length} of ${job.skills_required.length} required skills match (${pct}%)`);
  }
  if (matched.length >= 3) {
    reasons.push(`Strong overlap on: ${matched.slice(0, 3).join(', ')}`);
  }

  // Recency reasons
  if (hoursOld <= 6)  reasons.push('Posted in the last 6 hours — apply now');
  else if (hoursOld <= 24) reasons.push('Fresh listing — posted today');
  else if (hoursOld <= 72) reasons.push('Posted this week');

  // Remote match
  const wantsRemote = user.location.toLowerCase().includes('remote');
  if (wantsRemote && job.location.toLowerCase().includes('remote')) {
    reasons.push('Remote role matches your location preference');
  }

  // Experience fit
  const expBonus = scoreExperienceFit(job.title, user.experience);
  if (expBonus >= 8) {
    reasons.push(`Seniority level fits your ${user.experience} years experience`);
  }

  // Title relevance
  const titleBonus = scoreTitleRelevance(job.title, user.role);
  if (titleBonus >= 10) {
    reasons.push(`Job title closely matches your target role: ${user.role}`);
  }

  // Warnings
  if (missing.length > 0) {
    warnings.push(`Missing skills: ${missing.slice(0, 3).join(', ')}`);
  }
  if (hoursOld > 336) {
    warnings.push('Job posted over 2 weeks ago — may already be filled');
  }
  if (matched.length === 0) {
    warnings.push('No direct skill matches found — consider this a stretch role');
  }

  const verdict: WhyMatch['verdict'] =
    totalScore >= 75 ? 'strong' :
    totalScore >= 55 ? 'good'   :
    totalScore >= 35 ? 'partial': 'weak';

  return { reasons, warnings, verdict };
}

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 5 — Deduplication
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Build a deduplication key from job attributes.
 * Two jobs with the same title+company are considered duplicates
 * even if they came from different sources.
 */
function buildDedupeKey(job: JobPosting): string {
  const title   = job.title.toLowerCase().replace(/\s+/g, ' ').trim();
  const company = job.company.toLowerCase().replace(/\s+/g, ' ').trim();

  // Normalise seniority so "Senior React Dev" and "React Developer" at same
  // company are considered the same role
  const stripped = title
    .replace(/\b(senior|junior|lead|staff|principal|associate|sr|jr)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return `${company}::${stripped}`;
}

/**
 * Deduplicate a list of jobs.
 * When duplicates are found, keep the one with the highest freshness.
 * Also enforces company diversity — max 3 jobs per company in any feed section.
 */
function deduplicateJobs(
  jobs:            ScoredJob[],
  maxPerCompany:   number = 3
): ScoredJob[] {
  const seen        = new Map<string, ScoredJob>();
  const companyCnt  = new Map<string, number>();

  // Sort by total_score descending so we keep the best duplicate
  const sorted = [...jobs].sort((a, b) => b.total_score - a.total_score);

  for (const job of sorted) {
    const dk  = job.dedupe_key;
    const cnt = companyCnt.get(job.company) ?? 0;

    // Skip if we've already seen this exact role at this company
    if (seen.has(dk)) continue;

    // Skip if we already have maxPerCompany jobs from this company
    if (cnt >= maxPerCompany) continue;

    seen.set(dk, job);
    companyCnt.set(job.company, cnt + 1);
  }

  return [...seen.values()];
}

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 6 — Main scoring pipeline
// ─────────────────────────────────────────────────────────────────────────────

export async function scoreJobsForUser(userId: string): Promise<void> {
  logger.info({ userId }, 'Starting job scoring pipeline');

  const user = await queryOne<UserProfile>(
    'SELECT * FROM users WHERE id = $1',
    [userId]
  );
  if (!user) throw new Error(`User not found: ${userId}`);

  // Load company hiring stats for company bonus
  const companyRows = await query<any>(
    `SELECT company, active_jobs, hiring_score FROM company_stats`
  );
  const companyStats: Record<string, { active: number; hiring_score: number }> = {};
  for (const r of companyRows) {
    companyStats[r.company] = {
      active:       parseInt(r.active_jobs),
      hiring_score: parseInt(r.hiring_score),
    };
  }

  const jobs = await query<JobPosting>(
    `SELECT * FROM job_postings WHERE is_active = true`
  );

  logger.info({ count: jobs.length }, 'Scoring jobs');

  for (const job of jobs) {
    try {
      const { matched, missing } = countSkillMatches(user.skills, job.skills_required);
      const hoursOld = (Date.now() - new Date(job.fetched_at).getTime()) / 3_600_000;

      // Compute all factors
      const baseMatch     = scoreSkillOverlap(matched.length, job.skills_required.length);
      const skillBonus    = scoreSkillBonus(matched.length, job.skills_required.length);
      const recencyBonus  = scoreRecency(job.fetched_at);
      const remoteBonus   = scoreRemote(job, user);
      const titleBonus    = scoreTitleRelevance(job.title, user.role);
      const companyBonus  = scoreCompanyActivity(job.company, companyStats);
      const expBonus      = scoreExperienceFit(job.title, user.experience);
      const agePenalty    = penaliseAge(job.fetched_at);
      const overlapPenalty= penaliseLowOverlap(matched.length, job.skills_required.length);

      const breakdown: ScoreBreakdown = {
        base_match:       baseMatch,
        skill_bonus:      skillBonus,
        recency_bonus:    recencyBonus,
        remote_bonus:     remoteBonus,
        title_bonus:      titleBonus,
        company_bonus:    companyBonus,
        experience_bonus: expBonus,
        age_penalty:      agePenalty,
        overlap_penalty:  overlapPenalty,
      };

      // Match score — skill-focused, 0-100
      const matchScore = Math.min(98, Math.max(5,
        baseMatch + skillBonus + titleBonus + remoteBonus
      ));

      // Freshness score — time-focused, 0-100
      const freshnessScore = Math.min(100,
        recencyBonus * 4  // scale 0-25 → 0-100
      );

      // Total score — weighted combination of all factors
      const rawTotal =
        baseMatch      * 0.40 +
        skillBonus     * 0.15 +
        recencyBonus   * 0.20 +
        titleBonus     * 0.08 +
        remoteBonus    * 0.05 +
        companyBonus   * 0.05 +
        expBonus       * 0.07 +
        agePenalty     +        // penalties applied directly
        overlapPenalty;

      const totalScore = Math.min(99, Math.max(1, Math.round(rawTotal)));

      const callbackProb = computeCallbackProb(
        job, user, matched.length, job.skills_required.length, hoursOld
      );

      const whyMatch = buildWhyMatch(
        job, user, matched, missing, hoursOld, totalScore
      );

      // Upsert into job_scores
      await query(
        `INSERT INTO job_scores
           (job_id, user_id, match_score, freshness_score, callback_prob,
            total_score)
         VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (job_id, user_id) DO UPDATE SET
           match_score     = EXCLUDED.match_score,
           freshness_score = EXCLUDED.freshness_score,
           callback_prob   = EXCLUDED.callback_prob,
           total_score     = EXCLUDED.total_score,
           scored_at       = now()`,
        [job.id, userId, matchScore, freshnessScore, callbackProb, totalScore]
      );

      // Store why_match and score_breakdown in job_analyses
      await query(
        `INSERT INTO job_analyses
           (job_id, user_id, match_score, callback_prob, callback_factors)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (job_id, user_id) DO UPDATE SET
           match_score    = EXCLUDED.match_score,
           callback_prob  = EXCLUDED.callback_prob,
           callback_factors = EXCLUDED.callback_factors,
           updated_at     = now()`,
        [
          job.id,
          userId,
          matchScore,
          callbackProb,
          JSON.stringify({ ...whyMatch, breakdown }),
        ]
      );
    } catch (err) {
      logger.error({ err, jobId: job.id }, 'Failed to score job — skipping');
    }
  }

  logger.info({ userId, scored: jobs.length }, 'Scoring pipeline complete');
}

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 7 — Feed generation
// ─────────────────────────────────────────────────────────────────────────────

export async function updateCompanyStats(): Promise<void> {
  logger.info('Updating company stats');

  const companies = await query<any>(
    `SELECT
       company,
       COUNT(*)                                          AS total,
       COUNT(*) FILTER (WHERE is_active = true)          AS active,
       MAX(fetched_at)                                   AS last_posted,
       ARRAY_AGG(DISTINCT domain)
         FILTER (WHERE domain IS NOT NULL)               AS domains
     FROM job_postings
     GROUP BY company`
  );

  for (const c of companies) {
    const hoursOld    = (Date.now() - new Date(c.last_posted).getTime()) / 3_600_000;
    const recency     = hoursOld <= 24 ? 30 : hoursOld <= 72 ? 20 : hoursOld <= 168 ? 10 : 0;
    const hiringScore = Math.min(100, parseInt(c.active) * 10 + recency);

    await query(
      `INSERT INTO company_stats
         (company, total_jobs, active_jobs, last_posted_at, domains, hiring_score)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (company) DO UPDATE SET
         total_jobs     = EXCLUDED.total_jobs,
         active_jobs    = EXCLUDED.active_jobs,
         last_posted_at = EXCLUDED.last_posted_at,
         domains        = EXCLUDED.domains,
         hiring_score   = EXCLUDED.hiring_score,
         updated_at     = now()`,
      [
        c.company,
        parseInt(c.total),
        parseInt(c.active),
        c.last_posted,
        c.domains ?? [],
        hiringScore,
      ]
    );
  }

  logger.info({ count: companies.length }, 'Company stats updated');
}

async function fetchScoredJobs(
  userId:  string,
  where:   string,
  params:  unknown[],
  limit:   number
): Promise<ScoredJob[]> {
  try {
    const rows = await query<any>(
      `SELECT
         jp.*,
         js.match_score,
         js.freshness_score,
         js.callback_prob,
         js.total_score,
         ja.callback_factors
       FROM job_postings jp
       JOIN job_scores js
         ON js.job_id = jp.id AND js.user_id = $1
       LEFT JOIN job_analyses ja
         ON ja.job_id = jp.id AND ja.user_id = $1
       WHERE jp.is_active = true
         AND ${where}
       ORDER BY js.total_score DESC
       LIMIT ${limit}`,
      [userId, ...params]
    );

    const results: ScoredJob[] = [];

    for (const r of rows) {
      try {
        // Guard: skip rows with missing critical fields
        if (!r.id || !r.title || !r.company) {
          logger.warn({ jobId: r.id }, 'Skipping job row — missing critical fields');
          continue;
        }

        const hoursOld = r.fetched_at
          ? (Date.now() - new Date(r.fetched_at).getTime()) / 3_600_000
          : 9999;

        // Safely parse why_match from stored callback_factors JSON
        let whyMatch: WhyMatch = {
          reasons:  [],
          warnings: [],
          verdict:  'partial',  // safe default — never undefined
        };

        if (r.callback_factors) {
          try {
            const cf = typeof r.callback_factors === 'string'
              ? JSON.parse(r.callback_factors)
              : r.callback_factors;

            whyMatch = {
              reasons:  Array.isArray(cf.reasons)  ? cf.reasons  : [],
              warnings: Array.isArray(cf.warnings) ? cf.warnings : [],
              verdict:  ['strong', 'good', 'partial', 'weak'].includes(cf.verdict)
                          ? cf.verdict
                          : 'partial',
            };
          } catch (parseErr) {
            logger.warn({ jobId: r.id, parseErr }, 'callback_factors JSON parse failed — using defaults');
          }
        }

        // Safe score values — never NaN or undefined
        const safeScore = (v: any, fallback = 0) =>
          typeof v === 'number' && !isNaN(v) ? v : fallback;

        results.push({
          ...r,
          match_score:      safeScore(r.match_score),
          freshness_score:  safeScore(r.freshness_score),
          callback_prob:    safeScore(r.callback_prob),
          total_score:      safeScore(r.total_score),
          skills_required:  Array.isArray(r.skills_required) ? r.skills_required : [],
          hours_old:        Math.floor(hoursOld),
          is_new:           hoursOld < 24,
          dedupe_key:       buildDedupeKey(r),
          why_match:        whyMatch,
          score_breakdown:  {} as ScoreBreakdown,
        } as ScoredJob);

      } catch (rowErr) {
        logger.error({ rowErr, jobId: r?.id }, 'Failed to map job row — skipping');
      }
    }

    return results;

  } catch (queryErr: any) {
    logger.error({
      message: queryErr.message,
      where,
      userId,
    }, 'fetchScoredJobs query failed');
    return [];  // never throw — caller handles empty array
  }
}

export async function generateFeedForUser(userId: string): Promise<void> {
  logger.info({ userId }, 'Generating feed sections');

  const LIMIT = 60;

  // ── Helper: safe section save ──────────────────────────────────────────────
  // Validates UUIDs before inserting — bad UUIDs in the array cause Postgres errors
  async function saveSection(section: string, jobs: ScoredJob[]): Promise<void> {
    try {
      // Filter out any jobs with malformed or missing IDs
      const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const validJobs = jobs.filter((j) => {
        if (!j.id || !UUID_RE.test(j.id)) {
          logger.warn({ section, jobId: j.id }, 'Dropping job from feed — invalid UUID');
          return false;
        }
        return true;
      });

      if (validJobs.length === 0) {
        logger.info({ section }, 'Feed section empty after validation — skipping insert');
        return;
      }

      const jobIds = validJobs.map((j) => j.id);

      await query(
        `INSERT INTO daily_feed (user_id, section, job_ids)
         VALUES ($1, $2, $3::uuid[])
         ON CONFLICT (user_id, section) DO UPDATE SET
           job_ids      = EXCLUDED.job_ids,
           generated_at = now()`,
        [userId, section, jobIds]
      );

      logger.info({ section, count: jobIds.length }, 'Feed section saved');
    } catch (err: any) {
      logger.error({
        section,
        message: err.message,
        userId,
      }, 'Failed to save feed section — skipping');
      // Don't throw — one bad section should not kill the whole feed
    }
  }

  // ── Fresh Opportunities ────────────────────────────────────────────────────
  try {
    const fresh = deduplicateJobs(
      await fetchScoredJobs(
        userId,
        'js.freshness_score >= 60 AND js.match_score >= 25',
        [],
        LIMIT
      ),
      2
    ).slice(0, 12);

    await saveSection('fresh_opportunities', fresh);
  } catch (err) {
    logger.error({ err }, 'fresh_opportunities section failed');
  }

  // ── Best Matches ───────────────────────────────────────────────────────────
  try {
    const bestMatch = deduplicateJobs(
      await fetchScoredJobs(
        userId,
        'js.match_score >= 50',
        [],
        LIMIT
      ),
      3
    ).slice(0, 12);

    await saveSection('best_matches', bestMatch);
  } catch (err) {
    logger.error({ err }, 'best_matches section failed');
  }

  // ── High Callback ──────────────────────────────────────────────────────────
  try {
    const highCallback = deduplicateJobs(
      await fetchScoredJobs(
        userId,
        'js.callback_prob >= 40',
        [],
        LIMIT
      ),
      3
    ).slice(0, 10);

    await saveSection('high_callback', highCallback);
  } catch (err) {
    logger.error({ err }, 'high_callback section failed');
  }

  // ── Trending Companies ─────────────────────────────────────────────────────
  try {
    // Check company_stats has data first to avoid empty subquery crash
    const [companyCount] = await query<{ count: string }>(
      'SELECT COUNT(*) as count FROM company_stats WHERE hiring_score >= 30'
    );

    if (parseInt(companyCount?.count ?? '0') > 0) {
      const trendingCompanies = deduplicateJobs(
        await fetchScoredJobs(
          userId,
          `jp.company IN (
             SELECT company FROM company_stats
             WHERE hiring_score >= 30
             ORDER BY hiring_score DESC
             LIMIT 30
           )`,
          [],
          LIMIT
        ),
        2
      ).slice(0, 10);

      await saveSection('trending_companies', trendingCompanies);
    } else {
      logger.info('Skipping trending_companies — no company stats yet');
    }
  } catch (err) {
    logger.error({ err }, 'trending_companies section failed');
  }

  // ── Remote Only ────────────────────────────────────────────────────────────
  try {
    const remote = deduplicateJobs(
      await fetchScoredJobs(
        userId,
        `jp.location ILIKE '%remote%'`,
        [],
        LIMIT
      ),
      2
    ).slice(0, 10);

    await saveSection('remote_only', remote);
  } catch (err) {
    logger.error({ err }, 'remote_only section failed');
  }

  // ── Strong Verdict ─────────────────────────────────────────────────────────
  try {
    const allScored = await fetchScoredJobs(
      userId,
      'js.total_score >= 55',
      [],
      LIMIT
    );

    const strongVerdict = deduplicateJobs(
      allScored.filter((j) => j.why_match?.verdict === 'strong'),
      2
    ).slice(0, 8);

    // Only save if we have at least 1 result
    if (strongVerdict.length > 0) {
      await saveSection('strong_verdict', strongVerdict);
    } else {
      // Fall back to top total_score jobs when no 'strong' verdict jobs yet
      const topScored = deduplicateJobs(allScored, 2).slice(0, 8);
      await saveSection('strong_verdict', topScored);
    }
  } catch (err) {
    logger.error({ err }, 'strong_verdict section failed');
  }

  logger.info({ userId }, 'Feed generation complete');
}

export async function getFeedSection(
  userId:  string,
  section: string
): Promise<ScoredJob[]> {
  const feed = await queryOne<any>(
    `SELECT job_ids, generated_at FROM daily_feed
     WHERE user_id = $1 AND section = $2`,
    [userId, section]
  );

  if (!feed?.job_ids?.length) return [];

  // Check staleness — regenerate if feed is older than 2 hours
  const ageHours = (Date.now() - new Date(feed.generated_at).getTime()) / 3_600_000;
  if (ageHours > 2) {
    logger.info({ userId, section, ageHours }, 'Feed stale — regenerating');
    await generateFeedForUser(userId);
    return getFeedSection(userId, section);
  }

  const rows = await query<any>(
    `SELECT
       jp.*,
       js.match_score,
       js.freshness_score,
       js.callback_prob,
       js.total_score,
       ja.callback_factors
     FROM job_postings jp
     JOIN job_scores js ON js.job_id = jp.id AND js.user_id = $1
     LEFT JOIN job_analyses ja ON ja.job_id = jp.id AND ja.user_id = $1
     WHERE jp.id = ANY($2)
       AND jp.is_active = true
     ORDER BY js.total_score DESC`,
    [userId, feed.job_ids]
  );

  return rows.map((r: any) => {
    const hoursOld = (Date.now() - new Date(r.fetched_at).getTime()) / 3_600_000;

    let whyMatch: WhyMatch = { reasons: [], warnings: [], verdict: 'partial' };
    if (r.callback_factors) {
      try {
        const cf = typeof r.callback_factors === 'string'
          ? JSON.parse(r.callback_factors)
          : r.callback_factors;
        whyMatch = {
          reasons:  cf.reasons  ?? [],
          warnings: cf.warnings ?? [],
          verdict:  cf.verdict  ?? 'partial',
        };
      } catch { /* use defaults */ }
    }

    return {
      ...r,
      hours_old:      Math.floor(hoursOld),
      is_new:         hoursOld < 24,
      dedupe_key:     buildDedupeKey(r),
      why_match:      whyMatch,
      score_breakdown:{} as ScoreBreakdown,
    } as ScoredJob;
  });
}