import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { errorResponseSchema, schemaRef } from '../../common/openapi.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuthGuard, type AuthUser } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { LedgerService } from './ledger.service.js';
import {
  type LedgerPage,
  ledgerPageSchema,
  type PageQuery,
  pageQuerySchema,
  type Wallet,
  walletSchema,
} from './wallet.schemas.js';

const Unauthorized = () =>
  ApiResponse({
    status: 401,
    description: 'Missing, invalid or expired access token',
    schema: schemaRef(errorResponseSchema),
  });

@ApiTags('wallet')
@ApiBearerAuth()
@Controller('wallet')
@UseGuards(AuthGuard)
export class WalletController {
  constructor(
    private readonly ledger: LedgerService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @ApiResponse({
    status: 200,
    description: 'Credits balance. Credits have no cash value',
    schema: schemaRef(walletSchema),
  })
  @Unauthorized()
  async wallet(@CurrentUser() { userId }: AuthUser): Promise<Wallet> {
    await this.ledger.ensureGrant(userId);
    return { balance: await this.ledger.balance(userId) };
  }

  @Get('ledger')
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'offset', required: false, type: Number })
  @ApiResponse({
    status: 200,
    description: 'Every movement, newest first',
    schema: schemaRef(ledgerPageSchema),
  })
  @Unauthorized()
  async entries(
    @CurrentUser() { userId }: AuthUser,
    @Query(new ZodValidationPipe(pageQuerySchema)) query: PageQuery,
  ): Promise<LedgerPage> {
    await this.ledger.ensureGrant(userId);
    const [total, rows] = await Promise.all([
      this.prisma.ledgerEntry.count({ where: { userId } }),
      this.prisma.ledgerEntry.findMany({
        where: { userId },
        orderBy: { id: 'desc' },
        take: query.limit,
        skip: query.offset,
      }),
    ]);
    return {
      total,
      entries: rows.map((row) => ({
        amount: row.amount,
        reason: row.reason as LedgerPage['entries'][number]['reason'],
        wagerId: row.wagerId,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }
}
