import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { enableCors } from '../src/common/cors.js';

describe('CORS (e2e)', () => {
  it('allows listed origins only', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const app = moduleRef.createNestApplication();
    enableCors(app, ['http://localhost:8081']);
    await app.init();
    const preflight = (origin: string) =>
      request(app.getHttpServer())
        .options('/auth/login')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST');

    const allowed = await preflight('http://localhost:8081');
    const refused = await preflight('http://evil.example');

    expect(allowed.headers['access-control-allow-origin']).toBe(
      'http://localhost:8081',
    );
    expect(refused.headers['access-control-allow-origin']).toBeUndefined();
    await app.close();
  });
});
