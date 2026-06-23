/**
 * Wellfound (AngelList) adapter via RapidAPI
 * API: https://rapidapi.com/belchiorarkad-FqvHs2EDOtP/api/wellfound-api
 * Free tier: 100 req/month
 */
import axios from 'axios';
import { RawJobListing } from '../config/types';
import { logger } from '../config/logger';
import { inferSkills, inferDomain } from './skillInferrer';

// Wellfound via JSearch (most reliable free approach)
export async function fetchWellfound(role: string): Promise<RawJobListing[]> {
  if (!process.env.RAPIDAPI_KEY) {
    logger.warn('RAPIDAPI_KEY not set — skipping Wellfound');
    return [];
  }

  const results: RawJobListing[] = [];

  try {
    logger.info({ role }, 'Wellfound (via JSearch) fetching...');

    const response = await axios.get('https://jsearch.p.rapidapi.com/search', {
      headers: {
        'X-RapidAPI-Key':  process.env.RAPIDAPI_KEY!,
        'X-RapidAPI-Host': 'jsearch.p.rapidapi.com',
      },
      params: {
        query:       `${role} startup`,
        page:        1,
        num_pages:   1,
        date_posted: 'all',
      },
      timeout: 20000,
    });

    const jobs = response.data?.data ?? [];
    logger.info({ count: jobs.length }, 'Wellfound raw results');

    for (const j of jobs) {
      const descText = j.job_description ?? '';
      results.push({
        external_id:     `wf_${j.job_id}`,
        source:          'wellfound',
        title:           j.job_title ?? 'Untitled',
        company:         j.employer_name ?? 'Unknown',
        company_logo:    j.employer_logo ?? undefined,
        location:        j.job_is_remote ? 'Remote' : j.job_city ?? 'India',
        job_type:        'Full-time',
        salary_currency: 'USD',
        description:     descText.slice(0, 2000),
        skills_required: inferSkills(descText),
        apply_url:       j.job_apply_link ?? undefined,
        posted_at:       j.job_posted_at_datetime_utc ?? undefined,
        domain:          inferDomain(j.job_title ?? '', j.employer_name ?? '', descText),
        company_size:    'Startup',
      });
    }
  } catch (err: any) {
    logger.error({
      message: err.message,
      status:  err.response?.status,
    }, 'Wellfound fetch failed');
  }

  return results;
}