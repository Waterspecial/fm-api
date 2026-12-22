import { nextFixtures, type UpcomingFixture } from './next-fixtures.js';

const match = (gameweek: number, home: number, away: number) =>
  ({
    homeTeamId: home,
    awayTeamId: away,
    homeTeam: { shortName: `T${home}` },
    awayTeam: { shortName: `T${away}` },
    homeDifficulty: 2,
    awayDifficulty: 4,
    kickoff: null,
    gameweek: { number: gameweek },
  }) satisfies UpcomingFixture;

describe('nextFixtures', () => {
  it('keeps doubles, skips blanks and stops at five', () => {
    const fixtures = [
      match(1, 1, 2),
      match(1, 3, 1), // double
      match(2, 2, 3), // blank for team 1
      match(3, 1, 4),
      match(4, 1, 5),
      match(5, 1, 6),
      match(6, 1, 7),
    ];

    const next = nextFixtures(1, fixtures);

    expect(next.map((f) => f.gameweek)).toEqual([1, 1, 3, 4, 5]);
    expect(next[1]).toMatchObject({
      opponent: 'T3',
      home: false,
      difficulty: 4,
    });
  });
});
