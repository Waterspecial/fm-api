// Stake limits and states. Pure.
export const MIN_STAKE = 10;

const SHARE = { private: 0.25, public: 0.1 } as const;

export type Visibility = keyof typeof SHARE;

/** The most that can be staked from this balance. */
export function maxStake(balance: number, visibility: Visibility): number {
  return Math.floor(balance * SHARE[visibility]);
}

/** Why the stake isn't allowed, or null if it is. */
export function stakeProblem(
  stake: number,
  balance: number,
  visibility: Visibility,
): string | null {
  if (stake < MIN_STAKE) {
    return `The minimum stake is ${MIN_STAKE} credits`;
  }
  const max = maxStake(balance, visibility);
  if (stake > max) {
    return `You can stake at most ${max} credits on a ${visibility} wager`;
  }
  return null;
}
