import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import {
  FPL_LINK_QUEUE,
  FPL_QUEUE,
  queuePrefix,
  VERIFY_LINK_ATTEMPTS,
} from '../../common/queues.js';
import { ConfigModule } from '../../config/config.module.js';
import { ConfigService } from '../../config/config.service.js';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { FplLinkController } from './fpl-link.controller.js';
import { FplLinkService } from './fpl-link.service.js';

/** Part of the API. It only adds jobs to the queue; the worker processes them. */
@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    AuthModule,
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: { url: config.env.REDIS_URL },
        prefix: queuePrefix(config.env.NODE_ENV),
      }),
    }),
    BullModule.registerQueue({
      name: FPL_LINK_QUEUE,
      defaultJobOptions: {
        attempts: VERIFY_LINK_ATTEMPTS,
        backoff: { type: 'exponential', delay: 2_000 },
        // A kept job would make BullMQ ignore a new one with the same id.
        removeOnComplete: true,
        removeOnFail: true,
      },
    }),
    // To ask the worker for a squad.
    BullModule.registerQueue({ name: FPL_QUEUE }),
  ],
  controllers: [FplLinkController],
  providers: [FplLinkService],
})
export class FplLinkModule {}
