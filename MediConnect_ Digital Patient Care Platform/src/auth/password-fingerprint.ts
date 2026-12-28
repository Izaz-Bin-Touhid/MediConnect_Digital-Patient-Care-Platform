import { createHmac, timingSafeEqual } from 'node:crypto';

// Stored in the JWT so that changing the password invalidates older tokens.
// It is keyed with JWT_SECRET, so it reveals nothing about the password hash.
export function passwordFingerprint(passwordHash: string): string {
  return createHmac('sha256', process.env.JWT_SECRET ?? '')
    .update(passwordHash)
    .digest('base64url');
}

export function matchesPasswordFingerprint(
  value: unknown,
  passwordHash: string,
): boolean {
  if (typeof value !== 'string') {
    return false;
  }
  const actual = Buffer.from(value);
  const expected = Buffer.from(passwordFingerprint(passwordHash));
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
