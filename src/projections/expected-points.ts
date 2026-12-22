// The expected points model. Pure functions, no I/O.

export const MODEL_VERSION = 'v1';

export type PlayerPosition = 'GKP' | 'DEF' | 'MID' | 'FWD';

export interface PlayerForm {
  position: PlayerPosition;
  pointsPerGame: number;
  form: number;
  minutes: number;
  expectedGoals: number;
  expectedAssists: number;
  /** FPL's availability code: a, d, i, s, u or n. */
  status: string;
  chanceOfPlaying: number | null;
  /** Matches the player's club has finished this season. */
  teamGames: number;
}

export interface Projection {
  expectedPoints: number;
  low: number;
  high: number;
}

const GOAL_POINTS: Record<PlayerPosition, number> = {
  GKP: 6,
  DEF: 6,
  MID: 5,
  FWD: 4,
};

// Easy fixtures (1) raise the estimate, hard ones (5) lower it.
const DIFFICULTY_FACTOR: Record<number, number> = {
  1: 1.3,
  2: 1.15,
  3: 1,
  4: 0.85,
  5: 0.7,
};

const round = (n: number) => Math.round(n * 100) / 100;

/** 0 to 1: availability times how much of their club's minutes they've played. */
export function chanceOfPlaying(player: PlayerForm): number {
  const available =
    player.chanceOfPlaying !== null
      ? player.chanceOfPlaying / 100
      : player.status === 'a'
        ? 1
        : player.status === 'd'
          ? 0.5
          : 0;
  const share = player.teamGames
    ? Math.min(1, player.minutes / (player.teamGames * 75))
    : 1;
  return available * share;
}

/** Points in one match of average difficulty, if the player plays. */
function baseline(player: PlayerForm): number {
  const per90 = player.minutes > 0 ? 90 / player.minutes : 0;
  const attacking =
    player.expectedGoals * per90 * GOAL_POINTS[player.position] +
    player.expectedAssists * per90 * 3;
  // 2 points for playing 60 minutes, plus what their chances are worth.
  // Capped: a few minutes with one big chance would otherwise look huge.
  const underlying = Math.min(10, 2 + attacking);
  return 0.4 * player.pointsPerGame + 0.4 * player.form + 0.2 * underlying;
}

/** One gameweek: `difficulties` has one entry per match, so [] is a blank. */
export function projectGameweek(
  player: PlayerForm,
  difficulties: number[],
): Projection {
  const playing = chanceOfPlaying(player);
  const base = baseline(player);
  const expected = difficulties.reduce(
    (sum, d) => sum + base * (DIFFICULTY_FACTOR[d] ?? 1) * playing,
    0,
  );
  // The less certain they are to play, the wider the range.
  const spread = expected * (0.35 + 0.4 * (1 - playing));
  return {
    expectedPoints: round(expected),
    low: round(Math.max(0, expected - spread)),
    high: round(expected + spread),
  };
}
