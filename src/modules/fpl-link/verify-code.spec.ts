import { generateVerifyCode, teamNameHasCode } from './verify-code.js';

describe('verify code', () => {
  it('is FM plus 6 characters without look-alikes', () => {
    for (let i = 0; i < 200; i++) {
      expect(generateVerifyCode()).toMatch(/^FM[A-HJ-NP-Z2-9]{6}$/);
    }
  });

  it('matches the team name ignoring case and spaces', () => {
    expect(teamNameHasCode('Salah Days fm7k q4xz', 'FM7KQ4XZ')).toBe(true);
    expect(teamNameHasCode('Salah Days', 'FM7KQ4XZ')).toBe(false);
  });
});
