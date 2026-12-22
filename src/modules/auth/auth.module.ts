import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule } from '../../config/config.module.js';
import { ConfigService } from '../../config/config.service.js';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { AuthService } from './auth.service.js';
import { MeController } from './me.controller.js';
import { ACCESS_TOKEN_TTL_SECONDS } from './tokens.js';

/** Sign up, log in, refresh and log out. Part of the API, not the worker. */
@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    // Every JWT the API signs or checks uses this secret and lifetime.
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.env.JWT_SECRET,
        signOptions: { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
      }),
    }),
  ],
  controllers: [AuthController, MeController],
  providers: [AuthService, AuthGuard],
  // Other modules import AuthModule to protect their routes with AuthGuard.
  exports: [AuthService, AuthGuard, JwtModule],
})
export class AuthModule {}
