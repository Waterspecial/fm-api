import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { enableCors } from './common/cors.js';
import { buildOpenApiDocument } from './common/openapi.js';
import { ConfigService } from './config/config.service.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  app.enableShutdownHooks();
  enableCors(app, config.env.CORS_ORIGINS);

  // Swagger UI to try the API in a browser. Not served in production.
  if (config.env.NODE_ENV !== 'production') {
    SwaggerModule.setup('docs', app, buildOpenApiDocument(app));
  }

  await app.listen(config.env.PORT);
}
await bootstrap();
