import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '../config/config.module.js';
import { AuthModule } from '../modules/auth/auth.module.js';
import { RateLimitGuard } from './rate-limit.guard.js';

@Module({
  imports: [ConfigModule, AuthModule],
  providers: [{ provide: APP_GUARD, useClass: RateLimitGuard }],
})
export class RateLimitModule {}
