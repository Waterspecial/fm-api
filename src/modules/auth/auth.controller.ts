import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBody, ApiResponse, ApiTags } from '@nestjs/swagger';
import { errorResponseSchema, schemaRef } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import {
  type AuthTokens,
  authTokensSchema,
  type LoginInput,
  loginSchema,
  type RefreshTokenInput,
  refreshTokenSchema,
  type SignupInput,
  signupSchema,
} from './auth.schemas.js';
import { RateLimit } from '../../rate-limit/rate-limit.decorator.js';
import { AuthService } from './auth.service.js';

// An error response in the shared ErrorResponse shape.
const ApiError = (status: number, description: string) =>
  ApiResponse({ status, description, schema: schemaRef(errorResponseSchema) });

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('signup')
  @RateLimit({ limit: 5, windowSeconds: 3600, by: 'ip' })
  @ApiBody({ schema: schemaRef(signupSchema) })
  @ApiResponse({
    status: 201,
    description: 'Account created',
    schema: schemaRef(authTokensSchema),
  })
  @ApiError(400, 'Invalid input')
  @ApiError(409, 'Email already has an account')
  signup(
    @Body(new ZodValidationPipe(signupSchema)) body: SignupInput,
  ): Promise<AuthTokens> {
    return this.auth.signup(body);
  }

  // POST defaults to 201 Created; logging in creates nothing, so 200.
  @Post('login')
  @RateLimit(
    { limit: 5, windowSeconds: 60, by: 'email' },
    { limit: 20, windowSeconds: 60, by: 'ip' },
  )
  @HttpCode(HttpStatus.OK)
  @ApiBody({ schema: schemaRef(loginSchema) })
  @ApiResponse({
    status: 200,
    description: 'Logged in',
    schema: schemaRef(authTokensSchema),
  })
  @ApiError(400, 'Invalid input')
  @ApiError(401, 'Wrong email or password')
  login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
  ): Promise<AuthTokens> {
    return this.auth.login(body);
  }

  @Post('refresh')
  @RateLimit({ limit: 30, windowSeconds: 60, by: 'ip' })
  @HttpCode(HttpStatus.OK)
  @ApiBody({ schema: schemaRef(refreshTokenSchema) })
  @ApiResponse({
    status: 200,
    description: 'New tokens; the old refresh token stops working',
    schema: schemaRef(authTokensSchema),
  })
  @ApiError(400, 'Invalid input')
  @ApiError(401, 'Unknown, expired or revoked refresh token')
  refresh(
    @Body(new ZodValidationPipe(refreshTokenSchema)) body: RefreshTokenInput,
  ): Promise<AuthTokens> {
    return this.auth.refresh(body.refreshToken);
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBody({ schema: schemaRef(refreshTokenSchema) })
  @ApiResponse({
    status: 204,
    description: 'Logged out (also when already logged out)',
  })
  @ApiError(400, 'Invalid input')
  logout(
    @Body(new ZodValidationPipe(refreshTokenSchema)) body: RefreshTokenInput,
  ): Promise<void> {
    return this.auth.logout(body.refreshToken);
  }
}
