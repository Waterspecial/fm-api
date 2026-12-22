import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiResponse, ApiTags } from '@nestjs/swagger';
import { errorResponseSchema, schemaRef } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { RateLimit } from '../../rate-limit/rate-limit.decorator.js';
import { AuthGuard, type AuthUser } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  type FplLinkResponse,
  fplLinkSchema,
  type StartLinkInput,
  startLinkSchema,
} from './fpl-link.schemas.js';
import { FplLinkService } from './fpl-link.service.js';

const ApiError = (status: number, description: string) =>
  ApiResponse({ status, description, schema: schemaRef(errorResponseSchema) });

const ApiLink = (status: number, description: string) =>
  ApiResponse({ status, description, schema: schemaRef(fplLinkSchema) });

@ApiTags('fpl-link')
@ApiBearerAuth()
@Controller('fpl-link')
@UseGuards(AuthGuard)
export class FplLinkController {
  constructor(private readonly links: FplLinkService) {}

  @Post()
  @RateLimit({ limit: 10, windowSeconds: 3600, by: 'user' })
  @ApiBody({ schema: schemaRef(startLinkSchema) })
  @ApiLink(201, 'Put verifyCode in your FPL team name, then verify')
  @ApiError(400, 'Invalid input')
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(409, 'Already verified, or the FPL ID belongs to another account')
  start(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(startLinkSchema)) body: StartLinkInput,
  ): Promise<FplLinkResponse> {
    return this.links.start(user.userId, body.fplEntryId);
  }

  @Post('verify')
  @RateLimit({ limit: 10, windowSeconds: 3600, by: 'user' })
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiLink(202, 'Check queued; poll GET /fpl-link')
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(404, 'No link started')
  @ApiError(409, 'Already verified')
  @ApiError(410, 'Code expired; start again')
  @ApiError(503, 'Verification is unavailable; try again shortly')
  verify(@CurrentUser() user: AuthUser): Promise<FplLinkResponse> {
    return this.links.requestVerify(user.userId);
  }

  @Get()
  @ApiLink(200, 'The link and its status')
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(404, 'No link started')
  get(@CurrentUser() user: AuthUser): Promise<FplLinkResponse> {
    return this.links.get(user.userId);
  }
}
