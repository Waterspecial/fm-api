import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiError } from '../../common/api-error.js';
import { schemaRef } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AuthGuard, type AuthUser } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  type Leaderboard,
  type LeaderboardQuery,
  leaderboardQuerySchema,
  leaderboardSchema,
} from './leaderboard.schemas.js';
import { LeaderboardService } from './leaderboard.service.js';

@ApiTags('leaderboards')
@ApiBearerAuth()
@Controller('leaderboards')
@UseGuards(AuthGuard)
export class LeaderboardController {
  constructor(private readonly leaderboards: LeaderboardService) {}

  @Get()
  @ApiQuery({ name: 'groupId', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @ApiResponse({
    status: 200,
    description: 'Users ranked by credits, which have no cash value',
    schema: schemaRef(leaderboardSchema),
  })
  @ApiError(400, 'Invalid query')
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(404, 'No such group, or you are not in it')
  get(
    @CurrentUser() { userId }: AuthUser,
    @Query(new ZodValidationPipe(leaderboardQuerySchema))
    query: LeaderboardQuery,
  ): Promise<Leaderboard> {
    return this.leaderboards.get(userId, query);
  }
}
