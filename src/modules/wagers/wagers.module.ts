import { Module } from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { SocialModule } from '../social/social.module.js';
import { LeaderboardController } from './leaderboard.controller.js';
import { LeaderboardService } from './leaderboard.service.js';
import { LedgerService } from './ledger.service.js';
import { WagersController } from './wagers.controller.js';
import { WagersService } from './wagers.service.js';
import { WalletController } from './wallet.controller.js';

/** The API's side of credits and wagers. Settlement is not here: worker only. */
@Module({
  imports: [PrismaModule, AuthModule, SocialModule],
  controllers: [WalletController, WagersController, LeaderboardController],
  providers: [LedgerService, WagersService, LeaderboardService],
})
export class WagersModule {}
