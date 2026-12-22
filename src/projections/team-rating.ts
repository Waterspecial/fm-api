// Team rating and captain pick. Pure functions, no I/O.
import type { PlayerPosition, Projection } from './expected-points.js';

export interface SquadPlayer extends Projection {
  playerId: number;
  name: string;
  position: PlayerPosition;
  /** 1-11 start, 12-15 are the bench. */
  slot: number;
  /** One entry per match next gameweek; empty is a blank. */
  difficulties: number[];
}

export interface TeamRating {
  total: number;
  startingXi: number;
  bench: number;
  captaincy: number;
  fixtures: number;
}

// [minimum, maximum] starters per position.
const FORMATION: Record<PlayerPosition, [number, number]> = {
  GKP: [1, 1],
  DEF: [3, 5],
  MID: [2, 5],
  FWD: [1, 3],
};

type Scorer = Pick<SquadPlayer, 'position' | 'expectedPoints'>;

const sum = (players: Scorer[]) =>
  players.reduce((total, p) => total + p.expectedPoints, 0);

const byPoints = <T extends Scorer>(players: T[]) =>
  [...players].sort((a, b) => b.expectedPoints - a.expectedPoints);

/** The highest scoring legal eleven from the squad. */
export function bestEleven<T extends Scorer>(squad: T[]): T[] {
  const sorted = byPoints(squad);
  const count = (xi: T[], position: PlayerPosition) =>
    xi.filter((p) => p.position === position).length;

  // The minimum of each position first, then the best of the rest.
  const xi: T[] = [];
  for (const [position, [min]] of Object.entries(FORMATION)) {
    xi.push(...sorted.filter((p) => p.position === position).slice(0, min));
  }
  for (const player of sorted) {
    if (xi.length === 11) break;
    const [, max] = FORMATION[player.position];
    if (!xi.includes(player) && count(xi, player.position) < max) {
      xi.push(player);
    }
  }
  return xi;
}

export function pickCaptain(squad: SquadPlayer[]) {
  const [captain, viceCaptain] = byPoints(squad);
  return { captain, viceCaptain };
}

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const ratio = (a: number, b: number) => (b > 0 ? clamp(a / b) : 0);

/** Out of 100: XI 60, bench 10, captaincy 15, fixtures 15. */
export function rateTeam(
  squad: SquadPlayer[],
  captainId: number | undefined,
): TeamRating {
  const starters = squad.filter((p) => p.slot <= 11);
  const bench = squad.filter((p) => p.slot > 11);
  const captain = starters.find((p) => p.playerId === captainId);
  const best = byPoints(starters)[0];

  // A blank counts as the hardest fixture.
  const difficulties = starters.flatMap((p) =>
    p.difficulties.length ? p.difficulties : [5],
  );
  const average =
    difficulties.reduce((a, b) => a + b, 0) / (difficulties.length || 1);

  const parts = {
    startingXi: Math.round(60 * ratio(sum(starters), sum(bestEleven(squad)))),
    // A bench player worth as much as an average starter scores full marks.
    bench: Math.round(
      10 *
        ratio(
          sum(bench) / (bench.length || 1),
          sum(starters) / (starters.length || 1),
        ),
    ),
    captaincy: Math.round(
      15 * ratio(captain?.expectedPoints ?? 0, best?.expectedPoints ?? 0),
    ),
    fixtures: Math.round(15 * clamp((5 - average) / 3)),
  };
  return {
    total: parts.startingXi + parts.bench + parts.captaincy + parts.fixtures,
    ...parts,
  };
}
