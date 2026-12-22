import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { ConfigModule } from './config/config.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { FplLinkModule } from './modules/fpl-link/fpl-link.module.js';
import { SquadModule } from './modules/squad/squad.module.js';
import { AnalysisModule } from './modules/projections/analysis.module.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    AuthModule,
    FplLinkModule,
    SquadModule,
    AnalysisModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
