import { randomInt } from 'node:crypto';

// No 0, O, 1 or I: they're easy to mistype.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export const CODE_TTL_MS = 60 * 60 * 1000; // 1 hour

/** "FM" + 6 random characters. FPL team names allow 20, so it fits. */
export function generateVerifyCode(): string {
  let code = 'FM';
  for (let i = 0; i < 6; i++) {
    code += ALPHABET[randomInt(ALPHABET.length)];
  }
  return code;
}

/** Ignores case and spaces. */
export function teamNameHasCode(teamName: string, code: string): boolean {
  const normalise = (value: string) => value.replace(/\s/g, '').toUpperCase();
  return normalise(teamName).includes(normalise(code));
}
