import { logger } from '../config/logger';
import { ResumeData, ResumeScores } from '../config/types';

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 1 — Individual scoring factors
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Completeness score — does the resume have all expected sections?
 * Range: 0-100
 */
function scoreCompleteness(data: ResumeData): number {
  let score = 0;

  // Skills section (25 pts)
  if (data.extracted_skills.length >= 8)  score += 25;
  else if (data.extracted_skills.length >= 4) score += 15;
  else if (data.extracted_skills.length >= 1) score += 8;

  // Experience years mentioned (20 pts)
  if (data.experience_years >= 1) score += 20;
  else score += 5; // still give credit for mentioning any experience

  // Education (20 pts)
  if (data.education.length >= 1) score += 20;

  // Job titles in work history (15 pts)
  if (data.job_titles.length >= 2)  score += 15;
  else if (data.job_titles.length >= 1) score += 8;

  // Projects (10 pts)
  if (data.projects.length >= 2)  score += 10;
  else if (data.projects.length >= 1) score += 5;

  // Summary/objective (5 pts)
  if (data.summary.length > 50) score += 5;

  // Certifications bonus (5 pts)
  if (data.certifications.length >= 1) score += 5;

  return Math.min(100, score);
}

/**
 * Keyword score — how many high-demand tech keywords are present?
 * Based on a hardcoded list of currently in-demand skills.
 * Range: 0-100
 */
function scoreKeywords(data: ResumeData): number {
  const HIGH_DEMAND = [
    'react', 'nodejs', 'node.js', 'typescript', 'javascript', 'python',
    'aws', 'docker', 'kubernetes', 'postgresql', 'mongodb', 'redis',
    'graphql', 'rest api', 'git', 'ci/cd', 'linux', 'microservices',
    'system design', 'data structures', 'algorithms', 'nextjs', 'fastapi',
    'terraform', 'azure', 'gcp', 'machine learning', 'pytorch', 'tensorflow',
  ];

  const resumeLower = data.raw_text.toLowerCase();
  const found = HIGH_DEMAND.filter(kw => resumeLower.includes(kw.toLowerCase()));
  const ratio = found.length / HIGH_DEMAND.length;

  if (ratio >= 0.5) return 100;
  if (ratio >= 0.35) return 80;
  if (ratio >= 0.20) return 60;
  if (ratio >= 0.10) return 40;
  if (ratio >= 0.05) return 20;
  return 10;
}

/**
 * Market fit score — how well do the resume's skills match current market demand?
 * Compares against the top demanded skills we already track in market_stats.
 * Range: 0-100
 */
export function scoreMarketFit(
  resumeSkills:  string[],
  marketSkills:  Record<string, number>  // skill → % of jobs requiring it
): number {
  if (!resumeSkills.length || !Object.keys(marketSkills).length) return 50;

  const resumeLower = resumeSkills.map(s => s.toLowerCase());
  let weightedScore = 0;
  let totalWeight   = 0;

  for (const [skill, demandPct] of Object.entries(marketSkills)) {
    const weight = demandPct;
    totalWeight += weight;

    const has = resumeLower.some(r =>
      r.includes(skill.toLowerCase()) || skill.toLowerCase().includes(r)
    );
    if (has) weightedScore += weight;
  }

  if (totalWeight === 0) return 50;
  return Math.min(100, Math.round((weightedScore / totalWeight) * 100));
}

/**
 * Overall score — weighted composite of all factors.
 * Range: 0-100
 */
function scoreOverall(
  completeness: number,
  keywords:     number,
  marketFit:    number
): number {
  return Math.round(
    completeness * 0.35 +
    keywords     * 0.35 +
    marketFit    * 0.30
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 2 — Strengths and weaknesses analysis
// ─────────────────────────────────────────────────────────────────────────────

export function analyzeStrengths(data: ResumeData, scores: ResumeScores): string[] {
  const strengths: string[] = [];

  if (data.extracted_skills.length >= 8) {
    strengths.push(`Strong technical breadth with ${data.extracted_skills.length} identified skills`);
  }
  if (data.experience_years >= 3) {
    strengths.push(`${data.experience_years} years of professional experience clearly documented`);
  }
  if (data.certifications.length >= 1) {
    strengths.push(`Has ${data.certifications.length} professional certification(s) — strong signal for recruiters`);
  }
  if (data.projects.length >= 2) {
    strengths.push(`${data.projects.length} portfolio projects show practical application of skills`);
  }
  if (scores.market_fit_score >= 70) {
    strengths.push(`High market alignment — skills match ${scores.market_fit_score}% of current job demand`);
  }
  if (data.education.length >= 1) {
    strengths.push('Educational background clearly documented');
  }
  if (scores.keyword_score >= 70) {
    strengths.push('Resume contains many high-demand technical keywords');
  }

  return strengths.slice(0, 5);
}

export function analyzeWeaknesses(data: ResumeData, scores: ResumeScores): string[] {
  const weaknesses: string[] = [];

  if (data.extracted_skills.length < 4) {
    weaknesses.push('Too few technical skills listed — recruiters expect at least 6-8 skills');
  }
  if (data.experience_years === 0) {
    weaknesses.push('Years of experience not clearly stated — add explicit dates to work history');
  }
  if (data.education.length === 0) {
    weaknesses.push('Education section not found or unclear — always include degree and institution');
  }
  if (data.projects.length === 0) {
    weaknesses.push('No projects found — portfolio projects are critical for developer roles');
  }
  if (data.summary.length < 50) {
    weaknesses.push('Missing professional summary — a 3-4 line summary dramatically improves ATS scoring');
  }
  if (data.certifications.length === 0) {
    weaknesses.push('No certifications listed — even free certifications (Google, AWS free tier) add value');
  }
  if (scores.keyword_score < 40) {
    weaknesses.push('Resume lacks high-demand technical keywords that ATS systems scan for');
  }
  if (scores.market_fit_score < 40) {
    weaknesses.push(`Only ${scores.market_fit_score}% market alignment — consider adding skills currently in demand`);
  }

  return weaknesses.slice(0, 5);
}

export function identifyMissingSkills(
  resumeSkills: string[],
  marketSkills: Record<string, number>
): string[] {
  const resumeLower = resumeSkills.map(s => s.toLowerCase());

  return Object.entries(marketSkills)
    .filter(([skill, demand]) => demand >= 15) // only skills demanded in 15%+ of jobs
    .filter(([skill]) => !resumeLower.some(r =>
      r.includes(skill.toLowerCase()) || skill.toLowerCase().includes(r)
    ))
    .sort(([, a], [, b]) => b - a) // sort by demand descending
    .slice(0, 8)
    .map(([skill]) => skill);
}

export function generateImprovements(
  data:      ResumeData,
  scores:    ResumeScores,
  missing:   string[]
): string[] {
  const improvements: string[] = [];

  if (missing.length > 0) {
    improvements.push(
      `Build a project using ${missing.slice(0, 3).join(', ')} — these are in the top demanded skills right now`
    );
  }
  if (data.summary.length < 50) {
    improvements.push(
      'Add a 3-sentence professional summary at the top: what you do, your strongest skills, and what you are looking for'
    );
  }
  if (data.projects.length < 2) {
    improvements.push(
      'Add 2-3 portfolio projects with GitHub links, tech stack used, and the problem each project solved'
    );
  }
  if (data.certifications.length === 0) {
    improvements.push(
      'Get AWS Cloud Practitioner (free prep, $100 exam) — it appears in 30%+ of backend and DevOps job requirements'
    );
  }
  if (scores.keyword_score < 60) {
    improvements.push(
      'Quantify your impact with numbers: "Improved performance by 40%" is far stronger than "improved performance"'
    );
  }
  if (data.experience_years === 0) {
    improvements.push(
      'Add explicit date ranges (Month Year - Month Year) to every job to make experience duration clear'
    );
  }
  improvements.push(
    'Tailor your resume for each application — copy 3-5 exact keywords from the job description'
  );

  return improvements.slice(0, 6);
}

// ─────────────────────────────────────────────────────────────────────────────
// SECTION 3 — Master scorer
// ─────────────────────────────────────────────────────────────────────────────

export function scoreResume(
  data:         ResumeData,
  marketSkills: Record<string, number>
): {
  scores:       ResumeScores;
  strengths:    string[];
  weaknesses:   string[];
  missing:      string[];
  improvements: string[];
} {
  logger.info('Scoring resume');

  const completeness  = scoreCompleteness(data);
  const keywords      = scoreKeywords(data);
  const marketFit     = scoreMarketFit(data.extracted_skills, marketSkills);
  const overall       = scoreOverall(completeness, keywords, marketFit);

  const scores: ResumeScores = {
    overall_score:      overall,
    market_fit_score:   marketFit,
    completeness_score: completeness,
    keyword_score:      keywords,
  };

  const strengths    = analyzeStrengths(data, scores);
  const weaknesses   = analyzeWeaknesses(data, scores);
  const missing      = identifyMissingSkills(data.extracted_skills, marketSkills);
  const improvements = generateImprovements(data, scores, missing);

  logger.info({ overall, marketFit, completeness, keywords }, 'Resume scoring complete');

  return { scores, strengths, weaknesses, missing, improvements };
}