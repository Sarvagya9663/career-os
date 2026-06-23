import 'dotenv/config';
import { pool, query } from './pool';
import { logger } from '../config/logger';

async function seed() {
  logger.info('Seeding database...');

  // Default user
  await query(`
    INSERT INTO users (name, role, experience, skills, location, salary_expect, github_url)
    VALUES ($1, $2, $3, $4, $5, $6, $7)
    ON CONFLICT DO NOTHING
  `, [
    'Aditya Kumar',
    'Full-Stack Developer',
    3,
    ['React', 'Node.js', 'TypeScript', 'AWS', 'Python'],
    'Remote / Bangalore',
    '25 LPA',
    'https://github.com/adityakumar',
  ]);

  // Seed 30 days of market stats
  for (let i = 29; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const total = 2000 + Math.floor(Math.random() * 1200);
    await query(`
      INSERT INTO market_stats (stat_date, total_jobs, new_jobs, remote_jobs, top_skills, salary_dist)
      VALUES ($1, $2, $3, $4, $5, $6)
      ON CONFLICT (stat_date) DO NOTHING
    `, [
      date.toISOString().split('T')[0],
      total,
      Math.floor(total * 0.18),
      Math.floor(total * 0.44),
      JSON.stringify({ React: 72, 'Node.js': 68, TypeScript: 65, AWS: 55, Python: 48 }),
      JSON.stringify({ '<15L': 8, '15-22L': 22, '22-30L': 38, '30-40L': 24, '>40L': 8 }),
    ]);
  }

  logger.info('✓ Seed complete');
  await pool.end();
}

seed().catch((err) => {
  logger.error({ err }, 'Seed failed');
  process.exit(1);
});
