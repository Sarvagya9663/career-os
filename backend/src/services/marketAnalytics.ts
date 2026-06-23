import { query, queryOne } from '../db/pool';
import { logger } from '../config/logger';

// ─── Types ─────────────────────────────────────────────────────────────────

export interface SkillTrend {
  skill:      string;
  count:      number;
  pct:        number;       // % of all active jobs requiring this skill
  trend:      number;       // % change vs 7 days ago (positive = rising)
  label:      'rising' | 'stable' | 'falling' | 'new';
}

export interface MarketSnapshot {
  total_jobs:    number;
  remote_jobs:   number;
  remote_pct:    number;
  new_this_week: number;
  companies:     number;
  top_skills:    SkillTrend[];
  domains:       { domain: string; count: number; pct: number }[];
  computed_at:   string;
}

export interface PersonalisedInsight {
  match_skills:   string[];   // user skills that are in high demand
  gap_skills:     string[];   // top demanded skills user doesn't have
  opportunities:  string[];   // rising skills user already has
  learn_next:     string[];   // rising skills user doesn't have (worth learning)
  profile_score:  number;     // 0-100 how well profile matches market
}

// ─── Main computation ──────────────────────────────────────────────────────

export async function computeMarketSnapshot(): Promise<MarketSnapshot> {
  logger.info('Computing market snapshot from DB');

  // Total counts
  const [counts] = await query<any>(
    `SELECT
       COUNT(*)                                                       AS total,
       COUNT(*) FILTER (WHERE location ILIKE '%remote%')             AS remote,
       COUNT(*) FILTER (WHERE fetched_at > now() - INTERVAL '7 days') AS new_week,
       COUNT(DISTINCT company)                                        AS companies
     FROM job_postings WHERE is_active = true`
  );

  const total    = parseInt(counts.total)    || 0;
  const remote   = parseInt(counts.remote)   || 0;
  const newWeek  = parseInt(counts.new_week) || 0;
  const companies= parseInt(counts.companies)|| 0;

  // Current skill counts
  const currentSkills = await query<{ skill: string; count: string }>(
    `SELECT UNNEST(skills_required) AS skill, COUNT(*) AS count
     FROM job_postings
     WHERE is_active = true
     GROUP BY skill
     ORDER BY count DESC
     LIMIT 20`
  );

  // Skill counts from 7 days ago (jobs older than 7 days)
  const olderSkills = await query<{ skill: string; count: string }>(
    `SELECT UNNEST(skills_required) AS skill, COUNT(*) AS count
     FROM job_postings
     WHERE is_active = true
       AND fetched_at <= now() - INTERVAL '7 days'
     GROUP BY skill
     ORDER BY count DESC
     LIMIT 20`
  );

  const olderMap: Record<string, number> = {};
  for (const r of olderSkills) olderMap[r.skill] = parseInt(r.count);

  // Build skill trends
  const top_skills: SkillTrend[] = currentSkills.map((r) => {
    const current = parseInt(r.count);
    const older   = olderMap[r.skill] ?? 0;
    const pct     = total > 0 ? Math.round((current / total) * 100) : 0;

    let trend = 0;
    let label: SkillTrend['label'] = 'stable';

    if (older === 0 && current > 0) {
      trend = 100;
      label = 'new';
    } else if (older > 0) {
      trend = Math.round(((current - older) / older) * 100);
      label = trend >= 10 ? 'rising' : trend <= -10 ? 'falling' : 'stable';
    }

    return { skill: r.skill, count: current, pct, trend, label };
  });

  // Domain breakdown
  const domainRows = await query<{ domain: string; count: string }>(
    `SELECT COALESCE(domain, 'other') AS domain, COUNT(*) AS count
     FROM job_postings WHERE is_active = true
     GROUP BY domain ORDER BY count DESC LIMIT 8`
  );

  const domains = domainRows.map((r) => ({
    domain: r.domain,
    count:  parseInt(r.count),
    pct:    total > 0 ? Math.round((parseInt(r.count) / total) * 100) : 0,
  }));

  return {
    total_jobs:    total,
    remote_jobs:   remote,
    remote_pct:    total > 0 ? Math.round((remote / total) * 100) : 0,
    new_this_week: newWeek,
    companies,
    top_skills,
    domains,
    computed_at:   new Date().toISOString(),
  };
}

// ─── Personalisation ───────────────────────────────────────────────────────

export function computePersonalisedInsight(
  userSkills: string[],
  snapshot:   MarketSnapshot
): PersonalisedInsight {
  const userLower = userSkills.map((s) => s.toLowerCase());

  const hasSkill = (skill: string) =>
    userLower.some((u) => u.includes(skill.toLowerCase()) ||
                          skill.toLowerCase().includes(u));

  const match_skills: string[] = [];
  const gap_skills:   string[] = [];
  const opportunities:string[] = [];
  const learn_next:   string[] = [];

  for (const s of snapshot.top_skills) {
    const userHas = hasSkill(s.skill);

    if (userHas && s.pct >= 20)       match_skills.push(s.skill);
    if (!userHas && s.pct >= 25)      gap_skills.push(s.skill);
    if (userHas && s.label === 'rising')   opportunities.push(s.skill);
    if (!userHas && s.label === 'rising')  learn_next.push(s.skill);
  }

  // Profile score — how well user matches the top demanded skills
  const top10 = snapshot.top_skills.slice(0, 10);
  const matched = top10.filter((s) => hasSkill(s.skill)).length;
  const profile_score = Math.round((matched / Math.max(top10.length, 1)) * 100);

  return {
    match_skills:  match_skills.slice(0, 5),
    gap_skills:    gap_skills.slice(0, 4),
    opportunities: opportunities.slice(0, 3),
    learn_next:    learn_next.slice(0, 3),
    profile_score,
  };
}