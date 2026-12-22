import { stakeProblem } from './wager.rules.js';

describe('stakeProblem', () => {
  it('allows 25% privately and 10% publicly', () => {
    expect(stakeProblem(250, 1000, 'private')).toBeNull();
    expect(stakeProblem(251, 1000, 'private')).toMatch('at most 250');
    expect(stakeProblem(100, 1000, 'public')).toBeNull();
    expect(stakeProblem(101, 1000, 'public')).toMatch('at most 100');
  });

  it('has a minimum of 10', () => {
    expect(stakeProblem(9, 1000, 'private')).toMatch('minimum');
  });
});
