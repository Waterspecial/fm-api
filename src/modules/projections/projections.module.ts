import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { ProjectionsService } from './projections.service.js';
import { RecommendationsService } from './recommendations.service.js';

/** The worker's side: calculates what the API serves. */
@Module({
  imports: [PrismaModule],
  providers: [ProjectionsService, RecommendationsService],
  exports: [ProjectionsService, RecommendationsService],
})
export class ProjectionsModule {}
