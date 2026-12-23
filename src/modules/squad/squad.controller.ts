import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { errorResponseSchema, schemaRef } from '../../common/openapi.js';
import { AuthGuard, type AuthUser } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { type SquadResponse, squadResponseSchema } from './squad.schemas.js';
import { SquadService } from './squad.service.js';

@ApiTags('squad')
@ApiBearerAuth()
@Controller('me/squad')
@UseGuards(AuthGuard)
export class SquadController {
  constructor(private readonly squads: SquadService) {}

  @Get()
  @ApiResponse({
    status: 200,
    description: 'The squad; `squad` is null until the first sync finishes',
    schema: schemaRef(squadResponseSchema),
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, invalid or expired access token',
    schema: schemaRef(errorResponseSchema),
  })
  @ApiResponse({
    status: 404,
    description: 'No FPL team chosen',
    schema: schemaRef(errorResponseSchema),
  })
  get(@CurrentUser() user: AuthUser): Promise<SquadResponse> {
    return this.squads.getSquad(user.userId);
  }
}
