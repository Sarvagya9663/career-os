import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { logger } from './config/logger';
import { apiLimiter, aiLimiter, scanLimiter } from './middleware/rateLimiter';
import jobsRouter   from './routes/jobs';
import userRouter   from './routes/user';
import marketRouter from './routes/market';
import scanRouter   from './routes/scan';
import { startCronJob } from './jobs/scanJob';
import { pool } from './db/pool';
import feedRoutes from './routes/feed';
import resumeRouter from './routes/resume';
const app  = express();
const PORT = parseInt(process.env.PORT ?? '4000', 10);

/* ── Security & parsing ────────────────────────────────────────────────────── */
app.use(helmet());
app.use(cors({
  origin: process.env.CORS_ORIGIN?.split(',') ?? ['http://localhost:3000'],
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'x-cron-secret'],
}));
app.use(express.json({ limit: '256kb' }));
app.use(apiLimiter);

/* ── Health check ──────────────────────────────────────────────────────────── */
app.get('/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'connected', ts: new Date().toISOString() });
  } catch {
    res.status(503).json({ status: 'degraded', db: 'unreachable' });
  }
});

/* ── Routes ────────────────────────────────────────────────────────────────── */
app.use('/api/jobs',   jobsRouter);
// Apply stricter limiter only to the AI analysis endpoint
app.use('/api/jobs/:id/analyse', aiLimiter);
app.use('/api/feed', feedRoutes);

app.use('/api/user',   userRouter);
app.use('/api/market', marketRouter);
app.use('/api/scan',   scanLimiter, scanRouter);
app.use('/api/resume', resumeRouter);

/* ── 404 catch-all ─────────────────────────────────────────────────────────── */
app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

/* ── Global error handler ──────────────────────────────────────────────────── */
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error({ err }, 'Unhandled error');
  res.status(500).json({ error: 'Internal server error' });
});

/* ── Start ─────────────────────────────────────────────────────────────────── */
app.listen(PORT, () => {
  logger.info(`🚀 Career OS backend listening on port ${PORT}`);
  logger.info(`   NODE_ENV : ${process.env.NODE_ENV}`);
  logger.info(`   Database : ${process.env.DATABASE_URL ? 'configured' : '⚠ DATABASE_URL not set'}`);
  logger.info(`   Anthropic: ${process.env.ANTHROPIC_API_KEY ? 'configured' : '⚠ ANTHROPIC_API_KEY not set'}`);
  logger.info(`   RapidAPI : ${process.env.RAPIDAPI_KEY ? 'configured' : '⚠ RAPIDAPI_KEY not set'}`);

  if (process.env.NODE_ENV === 'production') {
    startCronJob();
    logger.info(`   Cron     : ${process.env.CRON_SCHEDULE ?? '0 6 * * *'}`);
  } else {
    logger.info('   Cron     : disabled in development (run npm run cron:run to test)');
  }
});

export default app;
