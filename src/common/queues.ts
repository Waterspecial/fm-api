// Queue and job names, in one place so the module, the processor and the
// scheduler can't drift apart through a typo.
export const FPL_QUEUE = 'fpl';
export const FPL_SYNC_JOB = 'sync';
export const SYNC_MANAGER_JOB = 'sync-manager';
export const SYNC_LIVE_JOB = 'sync-live';

export interface SyncManagerData {
  fplEntryId: number;
}

// Added to by the API, processed by the worker (ADR 0003).
export const FPL_LINK_QUEUE = 'fpl-link';
export const VERIFY_LINK_JOB = 'verify-link';

export const VERIFY_LINK_ATTEMPTS = 3;

export interface VerifyLinkData {
  linkId: string;
  verifyCode: string;
}

/** Tests get their own Redis keys, so a running dev worker never takes their jobs. */
export const queuePrefix = (nodeEnv: string) =>
  nodeEnv === 'test' ? 'bull-test' : 'bull';

// Credits and settlement, processed only by the worker.
export const WAGERS_QUEUE = 'wagers';
export const TOPUP_JOB = 'top-up';
export const SETTLE_JOB = 'settle';
