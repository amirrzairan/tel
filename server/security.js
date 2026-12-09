import crypto from 'node:crypto';

const production = process.env.NODE_ENV === 'production';

if (production) {
  const required = ['ADMIN_PASSWORD', 'ENCRYPTION_KEY', 'SESSION_SECRET'];
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) {
    throw new Error(`Set required production environment variables: ${missing.join(', ')}`);
  }
}

let masterKey;
if (process.env.ENCRYPTION_KEY) {
  masterKey = crypto.createHash('sha256').update(process.env.ENCRYPTION_KEY).digest();
} else {
  masterKey = crypto.randomBytes(32);
  console.warn('No ENCRYPTION_KEY set: using a temporary development-only key. Secrets will not survive a restart.');
}

const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export function encryptSecret(value) {
  if (!value) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(value) {
  if (!value) return null;
  try {
    const [ivPart, tagPart, encryptedPart] = value.split('.');
    const decipher = crypto.createDecipheriv('aes-256-gcm', masterKey, Buffer.from(ivPart, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(encryptedPart, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    throw new Error('Secret decryption failed. Verify that ENCRYPTION_KEY has not changed.');
  }
}

export function createSessionToken() {
  const expiresAt = Date.now() + 12 * 60 * 60 * 1000;
  const payload = `${expiresAt}.${crypto.randomBytes(24).toString('base64url')}`;
  const signature = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function isValidSession(token) {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [expiresAt, nonce, signature] = parts;
  if (!/^\d+$/.test(expiresAt) || Number(expiresAt) < Date.now() || !nonce) return false;
  const payload = `${expiresAt}.${nonce}`;
  const expected = crypto.createHmac('sha256', sessionSecret).update(payload).digest();
  let supplied;
  try {
    supplied = Buffer.from(signature, 'base64url');
  } catch {
    return false;
  }
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

export function passwordMatches(candidate) {
  if (typeof candidate !== 'string' || !process.env.ADMIN_PASSWORD) return false;
  const expected = Buffer.from(process.env.ADMIN_PASSWORD);
  const supplied = Buffer.from(candidate);
  if (expected.length !== supplied.length) {
    // Keep comparison time independent of the supplied password length.
    crypto.timingSafeEqual(expected, expected);
    return false;
  }
  return crypto.timingSafeEqual(expected, supplied);
}

export const authEnabled = Boolean(process.env.ADMIN_PASSWORD);
export const secretsPersistent = Boolean(process.env.ENCRYPTION_KEY);
