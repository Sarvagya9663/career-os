import { logger } from '../config/logger';
import { adapterGenerate } from './llmAdapter';
import { ResumeData, ResumeScores } from '../config/types';

// ─────────────────────────────────────────────────────────────────────────────
// All AI functions have complete static fallbacks.
// If Ollama is unavailable, returns useful deterministic output.
// ─────────────────────────────────────────────────────────────────────────────

const AI_TIMEOUT_MS = 25_000;

async function withTimeout<T>(promise: Promise<T>, fallback: T): Promise<T> {
  const timeout = new Promise<T>((resolve) =>
    setTimeout(() => resolve(fallback), AI_TIMEOUT_MS)
  );
  return Promise.race([promise, timeout]);
}

// ─────────────────────────────────────────────────────────────────────────────
// Resume AI Summary
// ─────────────────────────────────────────────────────────────────────────────

export async function generateResumeAISummary(
  data:        ResumeData,
  scores:      ResumeScores,
  targetRole?: string
): Promise<{ summary: string; ai_generated: boolean }> {

  const fallback = buildFallbackSummary(data, scores, targetRole);

  const aiPromise = (async (): Promise<{ summary: string; ai_generated: boolean }> => {
    logger.info('Generating AI resume summary via Ollama');

    const prompt = `You are a professional resume reviewer. Be concise and direct.

Candidate resume data:
- Skills: ${data.extracted_skills.slice(0, 10).join(', ') || 'none listed'}
- Experience: ${data.experience_years} years
- Previous job titles: ${data.job_titles.slice(0, 4).join(', ') || 'not listed'}
- Education: ${data.education.slice(0, 2).join(', ') || 'not listed'}
- Projects: ${data.projects.length} listed
- Certifications: ${data.certifications.length > 0 ? data.certifications.slice(0, 2).join(', ') : 'none'}
- Resume overall score: ${scores.overall_score}/100
- Market fit: ${scores.market_fit_score}/100
${targetRole ? `- Target role: ${targetRole}` : ''}

Write exactly 3 sentences:
1. Their current level and strongest technical strength.
2. What makes them stand out or their biggest gap.
3. What role they are best suited for right now.

No bullet points. No headers. Plain sentences only. Under 90 words.`;

    const result = await adapterGenerate(prompt);

    if (!result || result.length < 20) {
      throw new Error('AI returned insufficient response');
    }

    // Validate it looks like real sentences
    const sentenceCount = (result.match(/[.!?]/g) ?? []).length;
    if (sentenceCount < 2) throw new Error('Response does not look like sentences');

    logger.info('AI resume summary generated successfully');
    return { summary: result.trim(), ai_generated: true };
  })();

  return withTimeout(aiPromise, fallback).catch(() => fallback);
}

function buildFallbackSummary(
  data:        ResumeData,
  scores:      ResumeScores,
  targetRole?: string
): { summary: string; ai_generated: boolean } {
  const level = data.experience_years >= 6 ? 'Senior-level'
    : data.experience_years >= 3 ? 'Mid-level'
    : data.experience_years >= 1 ? 'Junior-level'
    : 'Entry-level';

  const topSkills = data.extracted_skills.slice(0, 3).join(', ') || 'software development';

  const fitComment = scores.market_fit_score >= 70
    ? `Strong market alignment at ${scores.market_fit_score}% — the skill set matches current industry demand well.`
    : scores.market_fit_score >= 45
    ? `Moderate market fit at ${scores.market_fit_score}% — adding a few in-demand skills would strengthen the profile significantly.`
    : `Market fit score of ${scores.market_fit_score}% indicates the profile would benefit from updating skills to match current demand.`;

  const roleTarget = targetRole ?? (data.job_titles[0] ?? 'software developer');

  const summary =
    `${level} professional with ${data.experience_years > 0 ? data.experience_years + ' years of experience' : 'developing experience'} in ${topSkills}. ` +
    `${fitComment} ` +
    `Best positioned for ${roleTarget} roles at the ${data.experience_years >= 4 ? 'mid to senior' : 'junior to mid'} level.`;

  return { summary, ai_generated: false };
}

// ─────────────────────────────────────────────────────────────────────────────
// Resume vs Job Match Analysis
// ─────────────────────────────────────────────────────────────────────────────

export async function generateJobMatchAnalysis(
  resumeText: string,
  jobTitle:   string,
  company:    string,
  jobSkills:  string[],
  userSkills: string[]
): Promise<{
  match_keywords:   string[];
  missing_keywords: string[];
  suggestions:      string[];
  rewrite_tips:     string;
  ai_generated:     boolean;
}> {

  // Always compute static keyword overlap first — this never fails
  const userLower     = userSkills.map(s => s.toLowerCase());
  const staticMatch   = jobSkills.filter(js =>
    userLower.some(u => u.includes(js.toLowerCase()) || js.toLowerCase().includes(u))
  );
  const staticMissing = jobSkills.filter(js =>
    !userLower.some(u => u.includes(js.toLowerCase()) || js.toLowerCase().includes(u))
  );

  const staticFallback = {
    match_keywords:   staticMatch,
    missing_keywords: staticMissing,
    suggestions: staticMissing.length > 0
      ? [`Add a bullet point to your experience demonstrating ${staticMissing[0]} — even a personal project counts`]
      : [`Quantify your achievements: "Reduced load time by 40%" is stronger than "improved performance"`],
    rewrite_tips: staticMissing.length > 0
      ? `Add ${staticMissing.slice(0, 2).join(' and ')} to your skills section and include them in at least one project or work bullet point.`
      : `You already match the core skills. Tailor your resume by copying exact phrases from the ${jobTitle} job description into your summary.`,
    ai_generated: false,
  };

  const aiPromise = (async () => {
    logger.info({ company, jobTitle }, 'Generating AI job match analysis');

    const prompt = `You are a resume expert. Analyse a resume against a job posting.

Resume excerpt:
${resumeText.slice(0, 600)}

Target job: ${jobTitle} at ${company}
Required skills for this job: ${jobSkills.join(', ')}
Skills already on resume: ${userSkills.join(', ')}

Write exactly 4 lines with these exact labels:
MATCHING: ${staticMatch.slice(0, 5).join(', ') || 'analyse from resume'}
MISSING: ${staticMissing.slice(0, 5).join(', ') || 'none identified'}
SUGGESTIONS: write one specific resume bullet point to add for this job
TIP: one sentence on how to customise this resume for this specific job

Label each line exactly as shown. Nothing else.`;

    const result = await adapterGenerate(prompt);
    if (!result || result.length < 20) throw new Error('Empty AI response');

    const output = { ...staticFallback, ai_generated: true };
    const lines  = result.split('\n').map(l => l.trim()).filter(Boolean);

    for (const line of lines) {
      const upper = line.toUpperCase();

      if (upper.startsWith('MATCHING:')) {
        const val = line.split(':').slice(1).join(':').trim();
        if (val && !/^(analyse|none|n\/a)/i.test(val)) {
          output.match_keywords = val.split(',').map(s => s.trim()).filter(Boolean);
        }
      }
      if (upper.startsWith('MISSING:')) {
        const val = line.split(':').slice(1).join(':').trim();
        if (val && !/^(none|n\/a)/i.test(val)) {
          output.missing_keywords = val.split(',').map(s => s.trim()).filter(Boolean);
        }
      }
      if (upper.startsWith('SUGGESTIONS:')) {
        const val = line.split(':').slice(1).join(':').trim();
        if (val && val.length > 10) output.suggestions = [val];
      }
      if (upper.startsWith('TIP:')) {
        const val = line.split(':').slice(1).join(':').trim();
        if (val && val.length > 10) output.rewrite_tips = val;
      }
    }

    logger.info('AI job match analysis generated successfully');
    return output;
  })();

  return withTimeout(aiPromise, staticFallback).catch(() => staticFallback);
}