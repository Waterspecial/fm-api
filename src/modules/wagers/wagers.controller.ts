import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiHeader,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ApiError } from '../../common/api-error.js';
import { schemaRef } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AuthGuard, type AuthUser } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  type CreateWagerInput,
  createWagerSchema,
  type MyWagersQuery,
  myWagersQuerySchema,
  type PublicWagersQuery,
  publicWagersQuerySchema,
  type Wager,
  type WagerPage,
  wagerPageSchema,
  wagerSchema,
} from './wagers.schemas.js';
import { WagersService } from './wagers.service.js';

const KeyHeader = () =>
  ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'A new UUID per action; repeat it when retrying',
  });

function requireKey(key: string | undefined): string {
  if (!key || key.length > 100) {
    throw new BadRequestException('An Idempotency-Key header is required');
  }
  return key;
}

const Page = () =>
  ApiResponse({ status: 200, schema: schemaRef(wagerPageSchema) });

@ApiTags('wagers')
@ApiBearerAuth()
@Controller()
@UseGuards(AuthGuard)
export class WagersController {
  constructor(private readonly wagers: WagersService) {}

  @Post('wagers')
  @KeyHeader()
  @ApiBody({ schema: schemaRef(createWagerSchema) })
  @ApiResponse({
    status: 201,
    description: 'Created; the stake is deducted. Credits have no cash value',
    schema: schemaRef(wagerSchema),
  })
  @ApiError(400, 'Invalid input, missing key, or stake outside the limits')
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(403, 'No verified FPL ID')
  @ApiError(404, 'No such group, or the opponent is not in it')
  @ApiError(409, 'No gameweek to wager on')
  @ApiError(422, 'Idempotency-Key reused for a different request')
  create(
    @CurrentUser() { userId }: AuthUser,
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodValidationPipe(createWagerSchema)) body: CreateWagerInput,
  ): Promise<Wager> {
    return this.wagers.create(userId, requireKey(key), body);
  }

  @Post('wagers/:id/accept')
  @HttpCode(HttpStatus.OK)
  @KeyHeader()
  @ApiResponse({
    status: 200,
    description: 'Matched; your stake is deducted',
    schema: schemaRef(wagerSchema),
  })
  @ApiError(400, 'Missing key, or stake over your limit')
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(403, 'No verified FPL ID')
  @ApiError(404, 'No such wager, or not offered to you')
  @ApiError(409, 'No longer open, or it is your own')
  @ApiError(422, 'Idempotency-Key reused for a different request')
  accept(
    @CurrentUser() { userId }: AuthUser,
    @Headers('idempotency-key') key: string | undefined,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Wager> {
    return this.wagers.accept(userId, requireKey(key), id);
  }

  @Post('wagers/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiResponse({ status: 200, schema: schemaRef(wagerSchema) })
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(403, 'Not the creator')
  @ApiError(404, 'No such wager')
  @ApiError(409, 'No longer open')
  cancel(
    @CurrentUser() { userId }: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<Wager> {
    return this.wagers.cancel(userId, id);
  }

  @Get('wagers/public')
  @ApiQuery({ name: 'gw', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @Page()
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(403, 'No verified FPL ID')
  publicBoard(
    @CurrentUser() { userId }: AuthUser,
    @Query(new ZodValidationPipe(publicWagersQuerySchema))
    query: PublicWagersQuery,
  ): Promise<WagerPage> {
    return this.wagers.publicBoard(userId, query);
  }

  @Get('me/wagers')
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @Page()
  @ApiError(401, 'Missing, invalid or expired access token')
  mine(
    @CurrentUser() { userId }: AuthUser,
    @Query(new ZodValidationPipe(myWagersQuerySchema)) query: MyWagersQuery,
  ): Promise<WagerPage> {
    return this.wagers.mine(userId, query);
  }

  @Get('groups/:id/wagers')
  @ApiQuery({ name: 'status', required: false, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @Page()
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(404, 'No such group, or you are not in it')
  forGroup(
    @CurrentUser() { userId }: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(myWagersQuerySchema)) query: MyWagersQuery,
  ): Promise<WagerPage> {
    return this.wagers.forGroup(userId, id, query);
  }
}
