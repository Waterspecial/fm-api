import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { errorResponseSchema, schemaRef } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AuthGuard, type AuthUser } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  type Briefing,
  briefingQuerySchema,
  briefingSchema,
} from './briefing.schemas.js';
import { BriefingService } from './briefing.service.js';

const ApiError = (status: number, description: string) =>
  ApiResponse({ status, description, schema: schemaRef(errorResponseSchema) });

@ApiTags('briefing')
@ApiBearerAuth()
@Controller('me/briefing')
@UseGuards(AuthGuard)
export class BriefingController {
  constructor(private readonly briefings: BriefingService) {}

  @Get()
  @ApiQuery({ name: 'gw', required: false, type: Number })
  @ApiResponse({
    status: 200,
    description: 'Recommendations for the gameweek (default: the next one)',
    schema: schemaRef(briefingSchema),
  })
  @ApiError(400, 'Invalid gameweek')
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(404, 'No FPL team chosen, or no such gameweek')
  get(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(briefingQuerySchema)) query: { gw?: number },
  ): Promise<Briefing> {
    return this.briefings.get(user.userId, query.gw);
  }
}
