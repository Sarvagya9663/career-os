import 'dotenv/config';
import { runScanJob } from './scanJob';
import { logger } from '../config/logger';

runScanJob()
  .then(() => { logger.info('Manual scan complete'); process.exit(0); })
  .catch((err) => { logger.error({ err }, 'Manual scan failed'); process.exit(1); });
