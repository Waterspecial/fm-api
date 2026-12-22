import {
  bestEleven,
  pickCaptain,
  rateTeam,
  type SquadPlayer,
} from './team-rating.js';

const positions = [
  'GKP',
  'DEF',
  'DEF',
  'DEF',
  'DEF',
  'MID',
  'MID',
  'MID',
  'MID',
  'FWD',
  'FWD',
  'GKP',
  'DEF',
  'MID',
  'FWD',
] as const;

// Starters score more than the bench, and player 6 is the best.
const squad: SquadPlayer[] = positions.map((position, i) => ({
  playerId: i + 1,
  name: `P${i + 1}`,
  position,
  slot: i + 1,
  expectedPoints: i === 5 ? 9 : i < 11 ? 4 : 2,
  low: 1,
  high: 10,
  difficulties: [3],
}));

describe('team rating', () => {
  it('builds a legal best eleven', () => {
    const xi = bestEleven(squad);

    expect(xi).toHaveLength(11);
    expect(xi.filter((p) => p.position === 'GKP')).toHaveLength(1);
  });

  it('adds up to at most 100', () => {
    const rating = rateTeam(squad, 6);

    expect(rating.startingXi).toBe(60);
    expect(rating.captaincy).toBe(15);
    expect(rating.total).toBe(
      rating.startingXi + rating.bench + rating.captaincy + rating.fixtures,
    );
    expect(rating.total).toBeLessThanOrEqual(100);
  });

  it('marks down a weak captain and picks the best one', () => {
    expect(rateTeam(squad, 1).captaincy).toBeLessThan(15);
    expect(pickCaptain(squad).captain.playerId).toBe(6);
  });
});
