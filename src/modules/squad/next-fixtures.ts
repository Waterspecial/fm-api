export interface UpcomingFixture {
  homeTeamId: number;
  awayTeamId: number;
  homeTeam: { shortName: string };
  awayTeam: { shortName: string };
  homeDifficulty: number;
  awayDifficulty: number;
  kickoff: Date | null;
  gameweek: { number: number } | null;
}

/** A club's next five matches, from fixtures already in kick-off order. */
export function nextFixtures(teamId: number, fixtures: UpcomingFixture[]) {
  return fixtures
    .filter((f) => f.homeTeamId === teamId || f.awayTeamId === teamId)
    .slice(0, 5)
    .map((f) => {
      const home = f.homeTeamId === teamId;
      return {
        gameweek: f.gameweek!.number,
        opponent: home ? f.awayTeam.shortName : f.homeTeam.shortName,
        home,
        difficulty: home ? f.homeDifficulty : f.awayDifficulty,
        kickoff: f.kickoff?.toISOString() ?? null,
      };
    });
}
