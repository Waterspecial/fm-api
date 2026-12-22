import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';

/** What the guard puts on the request for a signed-in user. */
export interface AuthUser {
  userId: string;
}

/** A request that has passed the AuthGuard. */
export interface AuthenticatedRequest extends Request {
  user: AuthUser;
}

const UNAUTHORIZED = 'Missing or invalid access token';

/** Lets a request through only with a valid `Authorization: Bearer <access token>`. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = bearerToken(request);
    if (!token) {
      throw new UnauthorizedException(UNAUTHORIZED);
    }

    try {
      // Checks the signature and the expiry; no database lookup.
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token);
      request.user = { userId: payload.sub };
      return true;
    } catch {
      // Same message for bad and expired tokens; the cause is never logged with the token.
      throw new UnauthorizedException(UNAUTHORIZED);
    }
  }
}

/** The token from "Bearer <token>", or undefined. */
function bearerToken(request: Request): string | undefined {
  const [type, token] = request.headers.authorization?.split(' ') ?? [];
  return type === 'Bearer' && token ? token : undefined;
}
