import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  generateRefreshToken,
  hashToken,
  REFRESH_TOKEN_TTL_MS,
} from './tokens.js';

/** What the API returns about a user. Never includes the password hash. */
export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  user: PublicUser;
}

const INVALID_LOGIN = 'Wrong email or password';

const INVALID_REFRESH = 'Invalid or expired refresh token';

@Injectable()
export class AuthService {
  // Verified when the email doesn't exist, so timing doesn't reveal which emails have accounts.
  private readonly dummyHash = argon2.hash('no-such-user-password', {
    type: argon2.argon2id,
  });

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async signup(input: {
    email: string;
    password: string;
    displayName: string;
  }): Promise<AuthTokens> {
    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
    });

    try {
      const user = await this.prisma.user.create({
        data: {
          email: normaliseEmail(input.email),
          displayName: input.displayName.trim(),
          passwordHash,
        },
      });
      return await this.issueTokens(user);
    } catch (error) {
      // P2002: the unique index on email failed, so the email is taken.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          'An account with this email already exists',
        );
      }
      throw error;
    }
  }

  async login(input: { email: string; password: string }): Promise<AuthTokens> {
    const user = await this.prisma.user.findUnique({
      where: { email: normaliseEmail(input.email) },
    });

    const hash = user?.passwordHash ?? (await this.dummyHash);
    const passwordOk = await argon2.verify(hash, input.password);

    if (!user || !passwordOk) {
      throw new UnauthorizedException(INVALID_LOGIN);
    }
    return this.issueTokens(user);
  }

  /** Swaps a refresh token for a new pair; the old one stops working. */
  async refresh(refreshToken: string): Promise<AuthTokens> {
    const tokenHash = hashToken(refreshToken);

    // Revoking the old token and saving the new one succeed or fail together.
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();

      // Check and revoke in one UPDATE, so the same token can't be used twice at once.
      const { count } = await tx.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now },
      });
      if (count === 0) {
        throw new UnauthorizedException(INVALID_REFRESH);
      }

      const { user } = await tx.refreshToken.findUniqueOrThrow({
        where: { tokenHash },
        include: { user: true },
      });
      return this.issueTokens(user, tx);
    });
  }

  async logout(refreshToken: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** The signed-in user. 401 if the account was deleted after the token was issued. */
  async getUser(userId: string): Promise<PublicUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, displayName: true },
    });
    if (!user) {
      throw new UnauthorizedException('Missing or invalid access token');
    }
    return user;
  }

  /** Signs an access token and saves a new refresh token (inside `db`'s transaction if given). */
  private async issueTokens(
    user: PublicUser,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<AuthTokens> {
    const refreshToken = generateRefreshToken();

    await db.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_MS),
      },
    });

    // `sub` is the standard JWT field for the user the token belongs to.
    const accessToken = await this.jwt.signAsync({ sub: user.id });

    return {
      accessToken,
      refreshToken,
      user: { id: user.id, email: user.email, displayName: user.displayName },
    };
  }
}

/** " A@X.com " and "a@x.com" are the same account. */
function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}
