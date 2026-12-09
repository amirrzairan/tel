import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NODE_ENV = 'development';
process.env.ENCRYPTION_KEY = 'test-encryption-key-do-not-use-in-production';
process.env.SESSION_SECRET = 'test-session-secret-do-not-use-in-production';
process.env.ADMIN_PASSWORD = 'a-long-test-password';

const security = await import('../server/security.js');

test('secrets are authenticated-encrypted and round-trip', () => {
  const value = '123456789:telegram-token-like-secret';
  const encrypted = security.encryptSecret(value);
  assert.notEqual(encrypted, value);
  assert.equal(security.decryptSecret(encrypted), value);
  assert.throws(() => security.decryptSecret(`${encrypted.slice(0, -1)}x`));
});

test('admin password comparison accepts only the configured value', () => {
  assert.equal(security.passwordMatches('a-long-test-password'), true);
  assert.equal(security.passwordMatches('wrong-password'), false);
  assert.equal(security.passwordMatches(null), false);
});

test('signed sessions are accepted and tampering is rejected', () => {
  const token = security.createSessionToken();
  assert.equal(security.isValidSession(token), true);
  assert.equal(security.isValidSession(`${token}x`), false);
  assert.equal(security.isValidSession(''), false);
});
