import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { BriefingController } from './briefing.controller.js';
import { BriefingService } from './briefing.service.js';
import { PlayersController } from './players.controller.js';
import { PlayersService } from './players.service.js';

/** The API's side: reads what the worker calculated. */
@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [BriefingController, PlayersController],
  providers: [BriefingService, PlayersService],
})
export class AnalysisModule {}
