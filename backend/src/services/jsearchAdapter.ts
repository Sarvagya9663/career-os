/**
 * JSearch adapter — RapidAPI's best free job aggregator.
 * Covers LinkedIn, Indeed, Glassdoor, ZipRecruiter and more.
 * Free tier: 200 requests/month  |  https://rapidapi.com/letscrape-6bRBa3QguO5/api/jsearch
 */
import axios from 'axios';
import { RawJobListing } from '../config/types';
import { logger } from '../config/logger';
import { inferSkills, inferDomain } from './skillInferrer';

const BASE = 'https://jsearch.p.rapidapi.com';

export async function fetchJSearch(keywords: string): Promise<RawJobListing[]> {
  if (!process.env.RAPIDAPI_KEY) {
    logger.warn('RAPIDAPI_KEY not set — skipping JSearch');
    return [];
  }

  const results: RawJobListing[] = [];

  try {
    logger.info({ keywords }, 'JSearch fetching...');

    const response = await axios.get(`${BASE}/search`, {
      headers: {
        'X-RapidAPI-Key': process.env.RAPIDAPI_KEY!,
        'X-RapidAPI-Host': 'jsearch.p.rapidapi.com',
      },
      params: {
        query: keywords,
        page: 1,
        num_pages: 1,
        country: 'in',
        date_posted: 'all',
      },
      timeout: 20000,
    });

    // Log raw response structure to debug
    logger.info({
      status: response.status,
      hasData: !!response.data,
      dataKeys: response.data ? Object.keys(response.data) : [],
      count: response.data?.data?.length ?? 0,
    }, 'JSearch raw response');

    const jobs = response.data?.data ?? [];

    if (!Array.isArray(jobs)) {
      logger.warn({ responseData: response.data }, 'JSearch unexpected response shape');
      return [];
    }

    logger.info({ count: jobs.length }, 'JSearch jobs found');

    for (const j of jobs) {
      try {
        const loc = j.job_is_remote
          ? 'Remote'
          : [j.job_city, j.job_state, j.job_country]
              .filter(Boolean)
              .join(', ') || 'India';

        const descText = [
          j.job_description ?? '',
          ...(j.job_highlights?.Qualifications ?? []),
          ...(j.job_highlights?.Responsibilities ?? []),
        ].join(' ');

        const skills =
          Array.isArray(j.job_required_skills) && j.job_required_skills.length > 0
            ? j.job_required_skills.slice(0, 12)
            : inferSkills(descText);

        results.push({
          external_id: `jsearch_${j.job_id}`,
          source:      'jsearch',
          title:       j.job_title ?? 'Untitled',
          company:     j.employer_name ?? 'Unknown',
          company_logo:j.employer_logo ?? undefined,
          location:    loc,
          job_type:    normaliseType(j.job_employment_type),
          salary_min:  j.job_min_salary ?? undefined,
          salary_max:  j.job_max_salary ?? undefined,
          salary_currency: j.job_salary_currency ?? 'INR',
          description: (j.job_description ?? '').slice(0, 2000),
          skills_required: skills,
          apply_url:   j.job_apply_link ?? undefined,
          posted_at:   j.job_posted_at_datetime_utc ?? undefined,
          domain:      inferDomain(
            j.job_title ?? '',
            j.employer_name ?? '',
            descText
          ),
        });
      } catch (parseErr) {
        logger.error({ parseErr, job: j?.job_id }, 'Failed to parse single JSearch job');
      }
    }
  } catch (err: any) {
    logger.error({
      message: err.message,
      status:  err.response?.status,
      data:    err.response?.data,
    }, 'JSearch fetch failed');
  }

  logger.info({ count: results.length }, 'JSearch returning results');
  return results;
}

function normaliseType(t?: string): string {
  if (!t) return 'Full-time';
  const u = t.toUpperCase();
  if (u.includes('FULL'))     return 'Full-time';
  if (u.includes('PART'))     return 'Part-time';
  if (u.includes('CONTRACT')) return 'Contract';
  if (u.includes('INTERN'))   return 'Internship';
  return 'Full-time';
}