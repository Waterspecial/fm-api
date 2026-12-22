import { randomInt } from 'node:crypto';

// No 0, O, 1 or I: they're easy to mistype.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(): string {
  return Array.from(
    { length: 10 },
    () => ALPHABET[randomInt(ALPHABET.length)],
  ).join('');
}
