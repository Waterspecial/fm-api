import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { SquadController } from './squad.controller.js';
import { SquadService } from './squad.service.js';

/** Part of the API: serves what the worker synced. */
@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [SquadController],
  providers: [SquadService],
})
export class SquadModule {}
