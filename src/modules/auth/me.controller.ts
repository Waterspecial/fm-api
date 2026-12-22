import { Controller, Get, UseGuards } from '@nestjs/common';
import { AuthGuard, type AuthUser } from './auth.guard.js';
import { AuthService, type PublicUser } from './auth.service.js';
import { CurrentUser } from './current-user.decorator.js';

@Controller('me')
@UseGuards(AuthGuard)
export class MeController {
  constructor(private readonly auth: AuthService) {}

  @Get()
  me(@CurrentUser() user: AuthUser): Promise<PublicUser> {
    return this.auth.getUser(user.userId);
  }
}
