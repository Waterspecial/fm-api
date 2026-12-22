import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from './config/config.service.js';

/** Settings shared by the real server and the tests. */
export function configureApp(app: NestExpressApplication): void {
  // Only as many proxies as we really have, or callers could fake their IP.
  app.set('trust proxy', app.get(ConfigService).env.TRUST_PROXY);
}
