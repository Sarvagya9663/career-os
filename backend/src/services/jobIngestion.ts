import { query, queryOne } from '../db/pool';
import { logger } from '../config/logger';
import { RawJobListing, JobPosting } from '../config/types';

/**
 * Upsert a batch of raw listings.
 * Returns { inserted, skipped } counts.
 */
export async function ingestJobs(
  listings: RawJobListing[]
): Promise<{ inserted: number; skipped: number }> {
  let inserted = 0;
  let skipped = 0;

  for (const job of listings) {
    try {
      const existing = await queryOne(
        'SELECT id FROM job_postings WHERE external_id = $1 AND source = $2',
        [job.external_id, job.source]
      );

      if (existing) {
        // Refresh active flag and fetched_at on re-fetch
        await query(
          `UPDATE job_postings SET is_active = true, fetched_at = now()
           WHERE external_id = $1 AND source = $2`,
          [job.external_id, job.source]
        );
        skipped++;
        continue;
      }

      await query(
        `INSERT INTO job_postings
           (external_id, source, title, company, company_logo, location,
            job_type, salary_min, salary_max, salary_currency,
            description, skills_required, apply_url, posted_at,
            domain, company_size)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
        [
          job.external_id,
          job.source,
          job.title,
          job.company,
          job.company_logo ?? null,
          job.location,
          job.job_type ?? 'Full-time',
          job.salary_min ?? null,
          job.salary_max ?? null,
          job.salary_currency ?? 'INR',
          job.description ?? null,
          job.skills_required,
          job.apply_url ?? null,
          job.posted_at ?? null,
          job.domain ?? null,
          job.company_size ?? null,
        ]
      );
      inserted++;
    } catch (err) {
      logger.error({ err, external_id: job.external_id }, 'Failed to ingest job');
    }
  }

  logger.info({ inserted, skipped }, 'Job ingestion complete');
  return { inserted, skipped };
}

/** Mark jobs older than N days as inactive */
export async function expireOldJobs(daysOld = 30): Promise<number> {
  const res = await query<{ count: string }>(
    `UPDATE job_postings SET is_active = false
     WHERE is_active = true AND fetched_at < now() - INTERVAL '${daysOld} days'
     RETURNING id`
  );
  logger.info({ expired: res.length }, `Expired jobs older than ${daysOld} days`);
  return res.length;
}

/** Fetch active jobs from DB with optional skill filters */
export async function getActiveJobs(limit = 200): Promise<JobPosting[]> {
  return query<JobPosting>(
    `SELECT * FROM job_postings
     WHERE is_active = true
     ORDER BY fetched_at DESC
     LIMIT $1`,
    [limit]
  );
}

/** Update today's market stat row */
export async function upsertMarketStat(): Promise<void> {
  const today = new Date().toISOString().split('T')[0];
  const [total] = await query<{ count: string }>(`SELECT COUNT(*) as count FROM job_postings WHERE is_active = true`);
  const [remote] = await query<{ count: string }>(`SELECT COUNT(*) as count FROM job_postings WHERE is_active = true AND location ILIKE '%remote%'`);
  const [newToday] = await query<{ count: string }>(`SELECT COUNT(*) as count FROM job_postings WHERE fetched_at::date = $1`, [today]);

  await query(
    `INSERT INTO market_stats (stat_date, total_jobs, new_jobs, remote_jobs)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (stat_date) DO UPDATE SET
       total_jobs  = EXCLUDED.total_jobs,
       new_jobs    = EXCLUDED.new_jobs,
       remote_jobs = EXCLUDED.remote_jobs`,
    [today, parseInt(total?.count ?? '0'), parseInt(newToday?.count ?? '0'), parseInt(remote?.count ?? '0')]
  );
}
