// Transfer rules and suggestions. Pure functions, no I/O.
import type { PlayerPosition } from './expected-points.js';

export const HIT_COST = 4;
export const MAX_PER_CLUB = 3;
const MAX_FREE_TRANSFERS = 5;

export interface MarketPlayer {
  playerId: number;
  name: string;
  position: PlayerPosition;
  teamId: number;
  /** In tenths. */
  price: number;
  status: string;
  /** Expected points over the next gameweeks. */
  expectedPoints: number;
}

/**
 * Free transfers for the next gameweek: one more each week, saved up to 5.
 * A wildcard or free hit week keeps what was saved.
 */
export function freeTransfers(
  history: { event: number; transfers: number }[],
  chips: { name: string; event: number }[],
): number {
  const unlimited = new Set(
    chips
      .filter((c) => c.name === 'wildcard' || c.name === 'freehit')
      .map((c) => c.event),
  );
  let free = 1; // after a team's first gameweek
  for (const { event, transfers } of history.slice(1)) {
    if (unlimited.has(event)) continue;
    free = Math.min(MAX_FREE_TRANSFERS, Math.max(free - transfers, 0) + 1);
  }
  return free;
}

/** Why this swap breaks a rule, or null if it's allowed. */
export function illegalSwap(
  squad: MarketPlayer[],
  out: MarketPlayer,
  incoming: MarketPlayer,
  bank: number,
): string | null {
  if (!squad.some((p) => p.playerId === out.playerId)) {
    return 'The player going out is not in your squad';
  }
  if (squad.some((p) => p.playerId === incoming.playerId)) {
    return 'The player coming in is already in your squad';
  }
  if (incoming.position !== out.position) {
    return 'Both players must play in the same position';
  }
  if (incoming.price > bank + out.price) {
    return 'Not enough money in the bank';
  }
  const fromClub = squad.filter(
    (p) => p.teamId === incoming.teamId && p.playerId !== out.playerId,
  ).length;
  if (fromClub >= MAX_PER_CLUB) {
    return `You already have ${MAX_PER_CLUB} players from that club`;
  }
  return null;
}

/** The best single swaps, each using a different player out and in. */
export function suggestTransfers(
  squad: MarketPlayer[],
  market: MarketPlayer[],
  bank: number,
  free: number,
  count = 3,
) {
  const hitCost = free > 0 ? 0 : HIT_COST;
  const swaps = squad
    .flatMap((out) =>
      market
        .filter(
          (incoming) =>
            incoming.status !== 'u' &&
            incoming.expectedPoints > out.expectedPoints &&
            !illegalSwap(squad, out, incoming, bank),
        )
        .map((incoming) => ({
          out,
          in: incoming,
          gain: incoming.expectedPoints - out.expectedPoints,
        })),
    )
    .sort((a, b) => b.gain - a.gain);

  const used = new Set<number>();
  const picked = [];
  for (const swap of swaps) {
    if (picked.length === count) break;
    if (used.has(swap.out.playerId) || used.has(swap.in.playerId)) continue;
    used.add(swap.out.playerId).add(swap.in.playerId);
    const gain = Math.round(swap.gain * 100) / 100;
    picked.push({
      out: swap.out,
      in: swap.in,
      gain,
      hitCost,
      worthIt: gain > hitCost,
    });
  }
  return picked;
}
