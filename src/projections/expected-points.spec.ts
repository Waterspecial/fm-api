import { type PlayerForm, projectGameweek } from './expected-points.js';

const player: PlayerForm = {
  position: 'MID',
  pointsPerGame: 5,
  form: 5,
  minutes: 900,
  expectedGoals: 4,
  expectedAssists: 2,
  status: 'a',
  chanceOfPlaying: null,
  teamGames: 10,
};

describe('projectGameweek', () => {
  it('returns a range around the estimate', () => {
    const p = projectGameweek(player, [3]);

    expect(p.expectedPoints).toBeGreaterThan(3);
    expect(p.low).toBeLessThan(p.expectedPoints);
    expect(p.high).toBeGreaterThan(p.expectedPoints);
  });

  it('gives zero for a blank or an injury', () => {
    const zero = { expectedPoints: 0, low: 0, high: 0 };

    expect(projectGameweek(player, [])).toEqual(zero);
    expect(projectGameweek({ ...player, status: 'i' }, [3])).toEqual(zero);
  });

  it('adds up a double and favours easy fixtures', () => {
    const one = projectGameweek(player, [3]).expectedPoints;

    expect(projectGameweek(player, [3, 3]).expectedPoints).toBeCloseTo(
      one * 2,
      1,
    );
    expect(projectGameweek(player, [2]).expectedPoints).toBeGreaterThan(one);
    expect(projectGameweek(player, [5]).expectedPoints).toBeLessThan(one);
  });

  it('handles a player who has not played yet', () => {
    const fresh = { ...player, minutes: 0, form: 0, pointsPerGame: 0 };

    expect(projectGameweek(fresh, [3]).expectedPoints).toBe(0);
  });
});
