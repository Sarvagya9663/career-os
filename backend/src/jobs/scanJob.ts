import cron from 'node-cron';

import { logger } from '../config/logger';
import { query } from '../db/pool';

import { fetchJSearch } from '../services/jsearchAdapter';
import { fetchLinkedIn } from '../services/linkedinAdapter';
import { fetchNaukri } from '../services/naukriAdapter';
import { fetchWellfound } from '../services/wellfoundAdapter';

import {
  ingestJobs,
  expireOldJobs,
  upsertMarketStat,
} from '../services/jobIngestion';

import {
  computeMarketSnapshot,
  computePersonalisedInsight,
} from '../services/marketAnalytics';

import { generateMarketSummary } from '../services/aiService';

import {
  scoreJobsForUser,
  generateFeedForUser,
  updateCompanyStats
} from '../services/feedEngine';

const SEARCH_TERMS = [
  'Full Stack Developer',
  'Frontend Engineer React',
  'Backend Node.js Engineer',
  'Software Engineer TypeScript',
  'DevOps AWS Engineer',
];

export async function runScanJob(): Promise<void> {
  const startTime = Date.now();

  logger.info('=== Job scan starting ===');

  // ─────────────────────────────────────────────
  // Fetch from all sources
  // ─────────────────────────────────────────────

  const sources = [
    {
      name: 'jsearch',
      fn: () =>
        Promise.all(
          SEARCH_TERMS.map((t) => fetchJSearch(t))
        ).then((r) => r.flat()),
    },

    {
      name: 'linkedin',
      fn: () =>
        Promise.all(
          SEARCH_TERMS.slice(0, 3).map((t) => fetchLinkedIn(t))
        ).then((r) => r.flat()),
    },

    {
      name: 'naukri',
      fn: () =>
        Promise.all(
          SEARCH_TERMS.slice(0, 3).map((t) => fetchNaukri(t))
        ).then((r) => r.flat()),
    },

    {
      name: 'wellfound',
      fn: () => fetchWellfound('software-engineer'),
    },
  ];

  for (const source of sources) {
    const t0 = Date.now();

    try {
      logger.info(`Fetching from ${source.name}...`);

      const listings = await source.fn();

      const { inserted, skipped } = await ingestJobs(listings);

      await query(
        `INSERT INTO scan_logs
          (source, status, jobs_found, jobs_new, duration_ms)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          source.name,
          'success',
          listings.length,
          inserted,
          Date.now() - t0,
        ]
      );

      logger.info(
        {
          source: source.name,
          found: listings.length,
          new: inserted,
          skipped,
        },
        'Source scan complete'
      );

    } catch (err) {

      logger.error(
        { err, source: source.name },
        'Source scan failed'
      );

      await query(
        `INSERT INTO scan_logs
          (source, status, error_msg, duration_ms)
         VALUES ($1, $2, $3, $4)`,
        [
          source.name,
          'error',
          String(err),
          Date.now() - t0,
        ]
      );
    }
  }

  // ─────────────────────────────────────────────
  // Cleanup + stats
  // ─────────────────────────────────────────────

  await expireOldJobs(30);

  await upsertMarketStat();

  // ─────────────────────────────────────────────
  // Compute market analytics
  // ─────────────────────────────────────────────

  try {

    logger.info('Computing market snapshot...');

    const snapshot = await computeMarketSnapshot();

    logger.info(
      {
        topSkills: snapshot.top_skills.slice(0, 5),
      },
      'Market snapshot computed'
    );

    // Get first/default user
    const users = await query<any>(
      `SELECT id, skills
       FROM users
       ORDER BY created_at ASC
       LIMIT 1`
    );

    const user = users[0];

    if (user) {

      const personalised =
        computePersonalisedInsight(
          user.skills ?? [],
          snapshot
        );

      logger.info(
        {
          profileScore: personalised.profile_score,
          gaps: personalised.gap_skills,
        },
        'Personalized insight computed'
      );

      // Generate AI summary
      const summary =
        await generateMarketSummary(
          snapshot,
          personalised
        );

      // Save insight
      await query(
        `INSERT INTO market_insights
          (
            user_id,
            summary,
            skill_trends,
            gaps,
            opportunities,
            raw_stats,
            ai_generated
          )
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [
          user.id,
          summary,
          JSON.stringify(snapshot.top_skills),
          JSON.stringify(personalised.gap_skills),
          JSON.stringify(personalised.opportunities),
          JSON.stringify({
            total: snapshot.total_jobs,
            remote_pct: snapshot.remote_pct,
          }),
          true,
        ]
      );

      logger.info('Market insight saved');
    }

  } catch (analyticsErr) {

    logger.error(
      { analyticsErr },
      'Market analytics generation failed'
    );
  }

  // ─────────────────────────────────────────────
  // Build personalized feeds
  // ─────────────────────────────────────────────
// Score jobs + generate feed for all users
  try {
    logger.info('Running post-scan feed generation...');

    await updateCompanyStats();
    logger.info('Company stats updated');

    const users = await query<any>('SELECT id FROM users');
    logger.info({ userCount: users.length }, 'Scoring for users');

    for (const user of users) {
      try {
        await scoreJobsForUser(user.id);
        logger.info({ userId: user.id }, 'Scoring done');

        await generateFeedForUser(user.id);
        logger.info({ userId: user.id }, 'Feed done');
      } catch (userErr: any) {
        logger.error({
          userId:  user.id,
          message: userErr.message,
          stack:   userErr.stack?.split('\n').slice(0, 3).join(' | '),
        }, 'Feed generation failed for user — continuing');
      }
    }

    logger.info('Post-scan feed generation complete');
  } catch (feedErr: any) {
    logger.error({
      message: feedErr.message,
      stack:   feedErr.stack?.split('\n').slice(0, 3).join(' | '),
    }, 'Feed generation block failed');
  }

  // ─────────────────────────────────────────────
  // Final log
  // ─────────────────────────────────────────────

  const totalMs = Date.now() - startTime;

  logger.info(
    { totalMs },
    '=== Job scan complete ==='
  );
}

/**
 * Register cron schedule
 */
export function startCronJob(): void {

  const schedule =
    process.env.CRON_SCHEDULE ?? '0 6 * * *';

  logger.info(
    { schedule },
    'Registering cron job'
  );

  cron.schedule(schedule, () => {

    runScanJob().catch((err) =>
      logger.error(
        { err },
        'Cron job crashed'
      )
    );

  });
}