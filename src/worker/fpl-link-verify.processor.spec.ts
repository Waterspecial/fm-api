import type { Job } from 'bullmq';
import { Prisma } from '../generated/prisma/client.js';
import { FplHttpError, type FplClient } from '../modules/fpl/fpl.client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { FplLinkVerifyProcessor } from './fpl-link-verify.processor.js';
import type { ManagerSyncQueue } from './manager-sync.queue.js';

const link = {
  id: 'link-1',
  fplEntryId: 123,
  verifyCode: 'FMABCDEF',
  codeExpiresAt: new Date(Date.now() + 60_000),
  status: 'checking',
};

const job = (attemptsMade = 0) =>
  ({
    name: 'verify-link',
    data: { linkId: 'link-1', verifyCode: 'FMABCDEF' },
    attemptsMade,
  }) as Job;

const httpError = (status: number) => new FplHttpError('url', status);

describe('FplLinkVerifyProcessor', () => {
  let findUnique: ReturnType<typeof vi.fn>;
  let updateMany: ReturnType<typeof vi.fn>;
  let getEntry: ReturnType<typeof vi.fn>;
  let add: ReturnType<typeof vi.fn>;
  let processor: FplLinkVerifyProcessor;

  beforeEach(() => {
    findUnique = vi.fn().mockResolvedValue(link);
    updateMany = vi.fn().mockResolvedValue({ count: 1 });
    getEntry = vi
      .fn()
      .mockResolvedValue({ id: 123, name: 'Team fmabcdef', secret: 'x' });
    add = vi.fn();
    processor = new FplLinkVerifyProcessor(
      { fplLink: { findUnique, updateMany } } as unknown as PrismaService,
      { getEntry } as unknown as FplClient,
      { add } as unknown as ManagerSyncQueue,
    );
  });

  const savedReason = () => updateMany.mock.calls[0][0].data.failureReason;

  it('verifies when the team name has the code', async () => {
    await expect(processor.process(job())).resolves.toBe('verified');
    expect(updateMany.mock.calls[0][0].data.status).toBe('verified');
    expect(add).toHaveBeenCalledWith(123);
  });

  it.each([
    ['code_not_found', () => getEntry.mockResolvedValue({ id: 1, name: 'No' })],
    ['entry_not_found', () => getEntry.mockRejectedValue(httpError(404))],
    ['fpl_unavailable', () => getEntry.mockRejectedValue(httpError(403))],
    ['fpl_unavailable', () => getEntry.mockResolvedValue({ changed: true })],
    [
      'code_expired',
      () =>
        findUnique.mockResolvedValue({ ...link, codeExpiresAt: new Date(0) }),
    ],
  ])('fails with %s', async (reason, arrange) => {
    arrange();

    await expect(processor.process(job())).resolves.toBe(reason);
    expect(savedReason()).toBe(reason);
  });

  it('fails with already_linked when the unique index rejects it', async () => {
    updateMany.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('dup', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(processor.process(job())).resolves.toBe('already_linked');
  });

  it('retries when FPL is down, then gives up on the last attempt', async () => {
    getEntry.mockRejectedValue(httpError(503));

    await expect(processor.process(job(0))).rejects.toThrow('503');
    expect(updateMany).not.toHaveBeenCalled();

    await expect(processor.process(job(2))).resolves.toBe('fpl_unavailable');
  });

  it.each([
    ['the user started again', { ...link, verifyCode: 'FMNEWONE' }],
    ['it is no longer checking', { ...link, status: 'pending' }],
    ['it is gone', null],
  ])('skips the job when %s', async (_name, current) => {
    findUnique.mockResolvedValue(current);

    await expect(processor.process(job())).resolves.toBe('skipped');
    expect(getEntry).not.toHaveBeenCalled();
    expect(updateMany).not.toHaveBeenCalled();
  });
});
