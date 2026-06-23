import { Router, Request, Response } from 'express';
import { logger } from '../config/logger';
import { runScanJob } from '../jobs/scanJob';
import { query } from '../db/pool';

const router = Router();

router.post('/', async (req: Request, res: Response) => {
  logger.info('Manual scan triggered via API');
  res.json({ message: 'Scan started', timestamp: new Date().toISOString() });
  runScanJob().catch((err) => logger.error({ err }, 'Manual scan failed'));
});

router.get('/status', async (_req: Request, res: Response) => {
  try {
    const rows = await query(
      `SELECT DISTINCT ON (source) source, status, jobs_found, jobs_new,
              error_msg, duration_ms, scanned_at
       FROM scan_logs
       ORDER BY source, scanned_at DESC`
    );
    res.json(rows);
  } catch (err) {
    logger.error({ err }, 'GET /api/scan/status failed');
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;