import { writeFileSync } from 'node:fs';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { buildOpenApiDocument } from '../common/openapi.js';

// Writes openapi.json at the repo root. Run with `npm run openapi` after any API change.
async function main() {
  // Preview mode reads the routes without creating providers, so no Postgres, Redis or .env is needed.
  const app = await NestFactory.create(AppModule, {
    preview: true,
    logger: false,
  });
  const document = buildOpenApiDocument(app);
  writeFileSync('openapi.json', `${JSON.stringify(document, null, 2)}\n`);
  await app.close();
  console.log('Wrote openapi.json');
}

await main();
