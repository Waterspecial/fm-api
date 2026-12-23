import type { INestApplication } from '@nestjs/common';

/** Lets browsers on the listed origins call the API. No list, no browser access. */
export function enableCors(app: INestApplication, origins: string[]): void {
  if (origins.length === 0) return;
  app.enableCors({ origin: origins, exposedHeaders: ['Retry-After'] });
}
