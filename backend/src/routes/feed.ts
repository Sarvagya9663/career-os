import { Router, Request, Response } from 'express';
import { query, queryOne } from '../db/pool';
import { logger } from '../config/logger';

const router = Router();

// GET /api/feed/:section?userId=
router.get('/:section', async (req: Request, res: Response) => {

  try {

    const section =
      req.params.section;

    const userId =
      req.query.userId as string;

    if (!userId) {
      return res.status(400).json({
        error: 'userId required'
      });
    }

    const feed = await queryOne<any>(
      `SELECT *
       FROM daily_feed
       WHERE user_id = $1
         AND section = $2`,
      [userId, section]
    );

    if (!feed) {
      return res.json([]);
    }

    const jobs = await query<any>(
      `SELECT
          jp.*,
          js.match_score,
          js.callback_prob,
          js.total_score
       FROM job_postings jp
       LEFT JOIN job_scores js
         ON jp.id = js.job_id
       WHERE jp.id = ANY($1)
         AND js.user_id = $2
       ORDER BY js.total_score DESC`,
      [
        feed.job_ids,
        userId
      ]
    );

    res.json(jobs);

  } catch (err) {

    logger.error(
      { err },
      'GET /api/feed failed'
    );

    res.status(500).json({
      error: 'Internal server error'
    });
  }
});

export default router;