import { Module } from '@nestjs/common';
import { ConfigModule } from '../../config/config.module.js';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { Explainer } from './explainer.js';
import { ProjectionsService } from './projections.service.js';
import { RecommendationsService } from './recommendations.service.js';

/** The worker's side: calculates what the API serves. */
@Module({
  imports: [ConfigModule, PrismaModule],
  providers: [Explainer, ProjectionsService, RecommendationsService],
  exports: [ProjectionsService, RecommendationsService],
})
export class ProjectionsModule {}
