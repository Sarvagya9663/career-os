import type { MarketSnapshot, PersonalisedInsight } from './marketAnalytics';
import { adapterGenerate } from './llmAdapter';
import { logger } from '../config/logger';
import {
  UserProfile,
  JobPosting,
  ProjectIdea,
  LinkedInConnection,
  CallbackFactors,
} from '../config/types';

/* ───────── Match Scoring ───────── */

export function computeMatchScore(job: JobPosting, user: UserProfile): number {
  const userNorm = user.skills.map((s) => s.toLowerCase().replace(/[\s.\-_]/g, ''));
  const jSkills  = job.skills_required;
  if (!jSkills.length) return 50;

  const matched = jSkills.filter((js) => {
    const jsN = js.toLowerCase().replace(/[\s.\-_]/g, '');
    return userNorm.some((u) => u.includes(jsN) || jsN.includes(u));
  }).length;

  const base  = Math.round((matched / jSkills.length) * 100);
  const bonus = matched >= jSkills.length * 0.7 ? 10 : matched >= jSkills.length * 0.5 ? 5 : 0;

  const locBonus =
    user.location.toLowerCase().includes('remote') &&
    job.location.toLowerCase().includes('remote') ? 8 : 0;

  return Math.max(5, Math.min(98, base + bonus + locBonus));
}


export function computeCallbackProb(job: JobPosting, user: UserProfile): number {
  const userNorm = user.skills.map((s) => s.toLowerCase().replace(/[\s.\-_]/g, ''));
  const matched  = job.skills_required.filter((js) => {
    const jsN = js.toLowerCase().replace(/[\s.\-_]/g, '');
    return userNorm.some((u) => u.includes(jsN) || jsN.includes(u));
  }).length;
  const total    = job.skills_required.length || 1;
  const hoursOld = (Date.now() - new Date(job.fetched_at).getTime()) / 3_600_000;

  let prob = (matched / total) * 40;
  prob += hoursOld <= 24 ? 20 : hoursOld <= 72 ? 12 : hoursOld <= 168 ? 6 : 2;
  prob += user.location.toLowerCase().includes('remote') &&
          job.location.toLowerCase().includes('remote') ? 10 : 4;
  if (user.github_url)         prob += 3;
  if (user.skills.length >= 6) prob += 2;

  return Math.min(92, Math.max(5, Math.round(prob)));
}



export function buildCallbackFactors(
  job: JobPosting,
  user: UserProfile
): CallbackFactors {
  return {
    skill_overlap: computeMatchScore(job, user),
    experience_fit: Math.min(100, user.experience * 18 + 20),
    location_match: 90,
    company_activity: 80,
    seniority_fit: 82,
    tips: 'Tailor resume to keywords and connect with team members.',
  };
}

/* ───────── AI ANALYSIS ───────── */

export async function generateAnalysis(
  job: JobPosting,
  user: UserProfile
): Promise<string> {
  try {
    const prompt = `
You are a career advisor.

Candidate:
${user.role}
Skills: ${user.skills.join(', ')}

Job:
${job.title}
${job.company}

Give:
1 match
2 growth
3 action

Under 60 words.
`;

    const result = await adapterGenerate(prompt);
    if (!result) throw new Error('No AI response');

    return result;
  } catch (err) {
    logger.error({ err }, 'generateAnalysis fallback');

    return `Your skills align well with ${job.company}. Strong opportunity for growth. Tailor resume before applying.`;
  }
}

/* ───────── AI PROJECTS (FINAL FIX) ───────── */

export async function generateProjects(
  job: JobPosting,
  user: UserProfile
): Promise<ProjectIdea[]> {

  let aiLines: string[] = [];

  try {
    logger.info({ jobId: job.id }, 'Generating project inspiration via Ollama');

    const prompt = `
Suggest 3 project ideas for a ${job.title} role.

Write exactly 3 lines.
Each line = project name + short description.
No JSON.
No numbering.
`;

    const raw = await adapterGenerate(prompt);

    if (raw) {
      aiLines = raw
        .split('\n')
        .map(l => l.trim())
        .filter(l => l.length > 20)
        .slice(0, 3);
    }

  } catch (err) {
    logger.error({ err }, 'AI inspiration failed');
  }

  const required = job.skills_required.slice(0, 3);

  return [0,1,2].map(i => ({
    name: extractName(aiLines[i]) ?? `${required[0] ?? 'Full Stack'} Project`,
    desc: extractDesc(aiLines[i]) ?? `Build using ${required.join(', ')}`,
    stack: buildStack(required),
    impact: 'Shows strong project relevance'
  }));
}

/* ───────── CONNECTIONS ───────── */

export async function generateConnections(
  job: JobPosting
): Promise<LinkedInConnection[]> {

  let names: string[] = [];

  try {
    const raw = await adapterGenerate(`
List 3 Indian names.
One per line.
No numbering.
`);

    if (raw) {
      names = raw
        .split('\n')
        .map(l => l.trim())
        .filter(l => l.length > 3)
        .slice(0, 3);
    }
  } catch {}

  const defaults = ['Priya Sharma','Rahul Mehta','Ananya Iyer'];

  return [0,1,2].map(i => {
    const name = names[i] ?? defaults[i];

    return {
      name,
      initials: name.split(' ').map(w => w[0]).join(''),
      role: `Engineer at ${job.company}`,
      mutual: Math.floor(Math.random()*5)+1,
      why: 'Potential connection'
    };
  });
}

/* ───────── HELPERS ───────── */

function extractName(line?: string): string | null {
  if (!line) return null;
  const idx = line.indexOf(':');
  if (idx > 0) return line.slice(0, idx).trim();
  return null;
}

function extractDesc(line?: string): string | null {
  if (!line) return null;
  const idx = line.indexOf(':');
  if (idx > 0) return line.slice(idx + 1).trim();
  return line;
}

function buildStack(required: string[]): string[] {
  const base = ['React','Node.js','PostgreSQL'];
  return [...new Set([...required, ...base])].slice(0,3);
}

export async function generateMarketSummary(
  snapshot: MarketSnapshot,
  personalised: PersonalisedInsight
): Promise<string> {
  try {
    logger.info('Generating market summary via Ollama');

    const rising = snapshot.top_skills
      .filter(s => s.label === 'rising')
      .slice(0, 3)
      .map(s => `${s.skill} (+${s.trend}%)`)
      .join(', ');

    const falling = snapshot.top_skills
      .filter(s => s.label === 'falling')
      .slice(0, 2)
      .map(s => `${s.skill} (${s.trend}%)`)
      .join(', ');

    const topSkill = snapshot.top_skills[0];

    const prompt = `You are a job market analyst. Write exactly 4 short sentences.

Facts:
- Total jobs: ${snapshot.total_jobs}
- Remote: ${snapshot.remote_pct}%
- Top skill: ${topSkill?.skill} (${topSkill?.pct}%)
- Rising: ${rising || 'none'}
- Falling: ${falling || 'none'}
- Profile score: ${personalised.profile_score}%
- Matches: ${personalised.match_skills.join(', ') || 'none'}
- Gaps: ${personalised.gap_skills.join(', ') || 'none'}
- Learn next: ${personalised.learn_next.join(', ') || 'none'}

Write:
1. Market demand
2. Fastest growing skill
3. User fit
4. One actionable advice

No bullets. Max 100 words.`;

    const result = await adapterGenerate(prompt);
    if (!result) throw new Error('No response');

    return result;

  } catch (err) {
    logger.error({ err }, 'Market summary fallback');

    const top = snapshot.top_skills[0];

    return `${top?.skill} is currently the most demanded skill at ${top?.pct}% of jobs. Your profile matches ${personalised.profile_score}% of the market. Consider improving ${personalised.gap_skills[0] ?? 'missing skills'} to increase opportunities. Focus on practical projects this week to strengthen your profile.`;
  }
}