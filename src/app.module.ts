import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule } from './config/config.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { FplLinkModule } from './modules/fpl-link/fpl-link.module.js';
import { SquadModule } from './modules/squad/squad.module.js';
import { AnalysisModule } from './modules/projections/analysis.module.js';
import { WagersModule } from './modules/wagers/wagers.module.js';
import { SocialModule } from './modules/social/social.module.js';
import { RateLimitModule } from './rate-limit/rate-limit.module.js';
import { RedisModule } from './redis/redis.module.js';
import { HealthController } from './health/health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    AuthModule,
    FplLinkModule,
    SquadModule,
    AnalysisModule,
    WagersModule,
    SocialModule,
    RedisModule,
    RateLimitModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService],
})
export class AppModule {}
