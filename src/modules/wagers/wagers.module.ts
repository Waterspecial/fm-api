import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { LedgerService } from './ledger.service.js';
import { WalletController } from './wallet.controller.js';

/** The API's side of credits and wagers. Settlement is not here: worker only. */
@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [WalletController],
  providers: [LedgerService],
})
export class WagersModule {}
