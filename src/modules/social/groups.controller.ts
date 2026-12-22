import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ApiError } from '../../common/api-error.js';
import { schemaRef } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { RateLimit } from '../../rate-limit/rate-limit.decorator.js';
import { AuthGuard, type AuthUser } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import {
  type CreateGroupInput,
  createGroupSchema,
  type Group,
  type GroupDetail,
  groupDetailSchema,
  type GroupList,
  groupListSchema,
  groupSchema,
  type JoinGroupInput,
  joinGroupSchema,
} from './groups.schemas.js';
import { GroupsService } from './groups.service.js';

@ApiTags('groups')
@ApiBearerAuth()
@Controller('groups')
@UseGuards(AuthGuard)
export class GroupsController {
  constructor(private readonly groups: GroupsService) {}

  @Post()
  @ApiBody({ schema: schemaRef(createGroupSchema) })
  @ApiResponse({ status: 201, schema: schemaRef(groupSchema) })
  @ApiError(400, 'Invalid input')
  @ApiError(401, 'Missing, invalid or expired access token')
  create(
    @CurrentUser() { userId }: AuthUser,
    @Body(new ZodValidationPipe(createGroupSchema)) body: CreateGroupInput,
  ): Promise<Group> {
    return this.groups.create(userId, body.name);
  }

  @Post('join')
  @RateLimit({ limit: 10, windowSeconds: 3600, by: 'user' })
  @HttpCode(HttpStatus.OK)
  @ApiBody({ schema: schemaRef(joinGroupSchema) })
  @ApiResponse({ status: 200, schema: schemaRef(groupSchema) })
  @ApiError(400, 'Invalid input')
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(404, 'Unknown invite code')
  join(
    @CurrentUser() { userId }: AuthUser,
    @Body(new ZodValidationPipe(joinGroupSchema)) body: JoinGroupInput,
  ): Promise<Group> {
    return this.groups.join(userId, body.inviteCode);
  }

  @Get()
  @ApiResponse({ status: 200, schema: schemaRef(groupListSchema) })
  @ApiError(401, 'Missing, invalid or expired access token')
  list(@CurrentUser() { userId }: AuthUser): Promise<GroupList> {
    return this.groups.list(userId);
  }

  @Get(':id')
  @ApiResponse({ status: 200, schema: schemaRef(groupDetailSchema) })
  @ApiError(400, 'Not a group id')
  @ApiError(401, 'Missing, invalid or expired access token')
  @ApiError(404, 'No such group, or you are not in it')
  get(
    @CurrentUser() { userId }: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<GroupDetail> {
    return this.groups.get(userId, id);
  }
}
