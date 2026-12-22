import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiResponse, ApiTags } from '@nestjs/swagger';
import { errorResponseSchema, schemaRef } from '../../common/openapi.js';
import { AuthGuard, type AuthUser } from './auth.guard.js';
import { type PublicUser, publicUserSchema } from './auth.schemas.js';
import { AuthService } from './auth.service.js';
import { CurrentUser } from './current-user.decorator.js';

@ApiTags('auth')
@ApiBearerAuth()
@Controller('me')
@UseGuards(AuthGuard)
export class MeController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  @ApiResponse({
    status: 200,
    description: 'The signed-in user',
    schema: schemaRef(publicUserSchema),
  })
  @ApiResponse({
    status: 401,
    description: 'Missing, invalid or expired access token',
    schema: schemaRef(errorResponseSchema),
  })
  me(@CurrentUser() user: AuthUser): Promise<PublicUser> {
    return this.auth.getUser(user.userId);
  }
}
