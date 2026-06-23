/**
 * LinkedIn Jobs adapter via RapidAPI
 * API: https://rapidapi.com/rockapis-rockapis-default/api/linkedin-job-search-api
 * Free tier: 100 req/month
 */
import axios from 'axios';
import { RawJobListing } from '../config/types';
import { logger } from '../config/logger';
import { inferSkills, inferDomain } from './skillInferrer';

// LinkedIn via JSearch (most reliable free source)
export async function fetchLinkedIn(keywords: string): Promise<RawJobListing[]> {
  if (!process.env.RAPIDAPI_KEY) {
    logger.warn('RAPIDAPI_KEY not set — skipping LinkedIn');
    return [];
  }

  const results: RawJobListing[] = [];

  try {
    logger.info({ keywords }, 'LinkedIn (via JSearch) fetching...');

    const response = await axios.get('https://jsearch.p.rapidapi.com/search', {
      headers: {
        'X-RapidAPI-Key':  process.env.RAPIDAPI_KEY!,
        'X-RapidAPI-Host': 'jsearch.p.rapidapi.com',
      },
      params: {
        query:       `${keywords} India`,
        page:        2,           // different page than jsearchAdapter to get different results
        num_pages:   1,
        date_posted: 'all',
      },
      timeout: 20000,
    });

    const jobs = response.data?.data ?? [];
    logger.info({ count: jobs.length }, 'LinkedIn raw results');

    for (const j of jobs) {
      const descText = j.job_description ?? '';
      results.push({
        external_id:     `li_${j.job_id}`,
        source:          'linkedin',
        title:           j.job_title ?? 'Untitled',
        company:         j.employer_name ?? 'Unknown',
        company_logo:    j.employer_logo ?? undefined,
        location:        j.job_is_remote ? 'Remote' : j.job_city ?? 'India',
        job_type:        'Full-time',
        salary_currency: 'INR',
        description:     descText.slice(0, 2000),
        skills_required: inferSkills(descText),
        apply_url:       j.job_apply_link ?? undefined,
        posted_at:       j.job_posted_at_datetime_utc ?? undefined,
        domain:          inferDomain(j.job_title ?? '', j.employer_name ?? '', descText),
      });
    }
  } catch (err: any) {
    logger.error({
      message: err.message,
      status:  err.response?.status,
    }, 'LinkedIn fetch failed');
  }

  return results;
}