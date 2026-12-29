import { createHash, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import * as OTPAuth from 'otpauth';

/** Session token: 256 random bits. The browser keeps it; the database keeps only its hash. */
export const newToken = () => randomBytes(32).toString('base64url');
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');

/** Passwords: argon2id, the current recommended password hash. */
export const hashPassword = (p: string) => hash(p);
export const checkPassword = (stored: string, p: string) => verify(stored, p).catch(() => false);
// Used when the email doesn't exist, so a wrong email takes as long as a wrong password.
let dummy: string | undefined;
export async function burnPasswordTime(p: string) {
  dummy ??= await hash('dummy-password-for-timing');
  await checkPassword(dummy, p);
}

/** 2-step login codes (TOTP: the 6-digit codes from Google Authenticator etc.). */
export function newTotpSecret() { return new OTPAuth.Secret({ size: 20 }).base32; }
export function totpUri(secret: string, label: string, issuer = 'Labdost') {
  return new OTPAuth.TOTP({ issuer, label, secret: OTPAuth.Secret.fromBase32(secret) }).toString();
}
export function checkTotp(secret: string, code: string) {
  const totp = new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret) });
  return totp.validate({ token: code.replace(/\s/g, ''), window: 1 }) !== null;
}
export function currentTotp(secret: string) {
  return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret) }).generate();
}
