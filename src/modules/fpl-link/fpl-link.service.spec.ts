import type { Queue } from 'bullmq';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { FplLinkService, STUCK_AFTER_MS } from './fpl-link.service.js';

const row = (overrides: object = {}) => ({
  id: 'link-1',
  userId: 'user-1',
  fplEntryId: 123,
  verifyCode: 'FMABCDEF',
  codeExpiresAt: new Date(Date.now() + 60_000),
  status: 'pending',
  failureReason: null,
  checkedAt: null,
  verifiedAt: null,
  ...overrides,
});

describe('FplLinkService.requestVerify', () => {
  const add = vi.fn();
  const updateMany = vi.fn();

  const service = (link: object | null) =>
    new FplLinkService(
      {
        fplLink: {
          findUnique: vi.fn().mockResolvedValue(link),
          updateMany,
        },
      } as unknown as PrismaService,
      { add } as unknown as Queue,
    );

  beforeEach(() => vi.clearAllMocks());

  it('queues one job per code', async () => {
    await service(row()).requestVerify('user-1');

    expect(add).toHaveBeenCalledWith(
      'verify-link',
      { linkId: 'link-1', verifyCode: 'FMABCDEF' },
      { jobId: 'link-1-FMABCDEF' },
    );
  });

  it('does not queue again while a recent check is running', async () => {
    const link = row({ status: 'checking', checkedAt: new Date() });

    await service(link).requestVerify('user-1');

    expect(add).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });

  it('queues again when a check is stuck', async () => {
    const checkedAt = new Date(Date.now() - STUCK_AFTER_MS - 1);

    await service(row({ status: 'checking', checkedAt })).requestVerify(
      'user-1',
    );

    expect(add).toHaveBeenCalledTimes(1);
  });

  it('gives 503 and restores the link when the queue is down', async () => {
    add.mockRejectedValueOnce(new Error('Redis is down'));

    await expect(service(row()).requestVerify('user-1')).rejects.toMatchObject({
      status: 503,
    });
    expect(updateMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { status: 'pending', checkedAt: null, failureReason: null },
      }),
    );
  });

  it.each([
    ['no link', null, 404],
    ['already verified', row({ status: 'verified' }), 409],
    ['expired code', row({ codeExpiresAt: new Date(0) }), 410],
  ])('rejects %s', async (_name, link, status) => {
    await expect(service(link).requestVerify('user-1')).rejects.toMatchObject({
      status,
    });
    expect(add).not.toHaveBeenCalled();
  });
});
