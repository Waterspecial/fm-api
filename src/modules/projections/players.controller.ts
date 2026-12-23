import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { errorResponseSchema, schemaRef } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AuthGuard, type AuthUser } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  type Comparison,
  compareQuerySchema,
  comparisonSchema,
  type PlayerList,
  playerListSchema,
  type PlayersQuery,
  playersQuerySchema,
  type SimulateInput,
  simulateSchema,
  type Simulation,
  simulationSchema,
} from './players.schemas.js';
import { PlayersService } from './players.service.js';

const ApiError = (status: number, description: string) =>
  ApiResponse({ status, description, schema: schemaRef(errorResponseSchema) });

@ApiTags('players')
@ApiBearerAuth()
@Controller()
@UseGuards(AuthGuard)
export class PlayersController {
  constructor(private readonly players: PlayersService) {}

  @Get('players')
  @ApiQuery({ name: 'search', required: false, type: String })
  @ApiQuery({
    name: 'position',
    required: false,
    enum: ['GKP', 'DEF', 'MID', 'FWD'],
  })
  @ApiQuery({ name: 'maxPrice', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @ApiResponse({
    status: 200,
    description: 'Players, best projections first',
    schema: schemaRef(playerListSchema),
  })
  @ApiError(400, 'Invalid query')
  @ApiError(401, 'Missing, invalid or expired access token')
  search(
    @Query(new ZodValidationPipe(playersQuerySchema)) query: PlayersQuery,
  ): Promise<PlayerList> {
    return this.players.search(query);
  }

  @Get('players/compare')
  @ApiQuery({ name: 'ids', description: '2 to 4 player ids, comma separated' })
  @ApiResponse({
    status: 200,
    description: 'The players side by side',
    schema: schemaRef(comparisonSchema),
  })
  @ApiError(400, 'Invalid ids')
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(404, 'No such player')
  compare(
    @Query(new ZodValidationPipe(compareQuerySchema)) query: { ids: number[] },
  ): Promise<Comparison> {
    return this.players.compare(query.ids);
  }

  @Post('simulate/transfer')
  @HttpCode(HttpStatus.OK)
  @ApiBody({ schema: schemaRef(simulateSchema) })
  @ApiResponse({
    status: 200,
    description: 'Projected points before and after',
    schema: schemaRef(simulationSchema),
  })
  @ApiError(400, 'Invalid input, or a transfer that breaks the rules')
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(404, 'No squad yet, or no such player')
  simulate(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(simulateSchema)) body: SimulateInput,
  ): Promise<Simulation> {
    return this.players.simulate(user.userId, body);
  }
}
