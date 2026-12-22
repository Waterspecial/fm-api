import {
  freeTransfers,
  illegalSwap,
  type MarketPlayer,
  suggestTransfers,
} from './transfers.js';

const player = (playerId: number, over: Partial<MarketPlayer> = {}) => ({
  playerId,
  name: `P${playerId}`,
  position: 'MID' as const,
  teamId: playerId,
  price: 60,
  status: 'a',
  expectedPoints: 10,
  ...over,
});

const weeks = (...transfers: number[]) =>
  transfers.map((t, i) => ({ event: i + 1, transfers: t }));

describe('freeTransfers', () => {
  it('rolls over up to five', () => {
    expect(freeTransfers(weeks(0), [])).toBe(1);
    expect(freeTransfers(weeks(0, 0), [])).toBe(2);
    expect(freeTransfers(weeks(0, 0, 0, 0, 0, 0, 0), [])).toBe(5);
  });

  it('spends them and never goes negative', () => {
    expect(freeTransfers(weeks(0, 3), [])).toBe(1);
  });

  it('keeps what was saved in a wildcard week', () => {
    const chips = [{ name: 'wildcard', event: 3 }];

    expect(freeTransfers(weeks(0, 0, 9), chips)).toBe(2);
  });
});

describe('transfers', () => {
  const squad = [
    player(1),
    player(2, { teamId: 9 }),
    player(3, { teamId: 9 }),
    player(4, { teamId: 9 }),
  ];

  it('rejects budget, position and club breaks', () => {
    const [out] = squad;

    expect(illegalSwap(squad, out, player(8, { price: 70 }), 5)).toMatch(
      'money',
    );
    expect(illegalSwap(squad, out, player(8, { position: 'FWD' }), 5)).toMatch(
      'position',
    );
    expect(illegalSwap(squad, out, player(8, { teamId: 9 }), 5)).toMatch(
      'club',
    );
    expect(illegalSwap(squad, out, player(8), 0)).toBeNull();
  });

  it('suggests distinct swaps and only takes a hit that pays', () => {
    const market = [
      player(8, { expectedPoints: 20 }),
      player(9, { expectedPoints: 13 }),
    ];

    const free = suggestTransfers(squad, market, 0, 1);
    expect(free.map((s) => s.in.playerId)).toEqual([8, 9]);
    expect(free[0]).toMatchObject({ gain: 10, hitCost: 0, worthIt: true });

    const hit = suggestTransfers(squad, market, 0, 0);
    expect(hit[1]).toMatchObject({ gain: 3, hitCost: 4, worthIt: false });
  });
});
