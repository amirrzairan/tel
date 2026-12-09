import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function unusedPort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForHealth(baseUrl, child) {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Test server exited early with code ${child.exitCode}`);
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) return;
    } catch {
      // The child is still starting; try again briefly.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for the test server.');
}

test('admin API requires login, keeps secrets private and manages bot drafts', async (t) => {
  const port = await unusedPort();
  const dataDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'tel-admin-api-'));
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: root,
    env: {
      ...process.env,
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      DATA_DIR: dataDirectory,
      ADMIN_PASSWORD: 'test-admin-password-long',
      ENCRYPTION_KEY: 'test-encryption-key-long-enough',
      SESSION_SECRET: 'test-session-secret-long-enough',
      PUBLIC_URL: '',
      OPENAI_API_KEY: '',
    },
    stdio: 'ignore',
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  t.after(async () => {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
      await new Promise((resolve) => child.once('exit', resolve));
    }
    await fs.rm(dataDirectory, { recursive: true, force: true });
  });

  await waitForHealth(baseUrl, child);
  const authStatus = await fetch(`${baseUrl}/api/auth/status`).then((response) => response.json());
  assert.deepEqual(authStatus, { required: true, authenticated: false });

  const unauthorized = await fetch(`${baseUrl}/api/bootstrap`);
  assert.equal(unauthorized.status, 401);
  assert.equal(unauthorized.headers.get('x-session-expired'), 'true');

  const rejectedLogin = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: 'wrong-password' }),
  });
  assert.equal(rejectedLogin.status, 401);

  const login = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: 'test-admin-password-long' }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);

  const headers = { cookie };
  const before = await fetch(`${baseUrl}/api/bootstrap`, { headers }).then((response) => response.json());
  assert.equal(before.runtime.demoData, true);
  assert.equal(before.bots.length, 3);
  assert.equal(Object.hasOwn(before.settings, 'aiKeyEnc'), false);

  const create = await fetch(`${baseUrl}/api/bots`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'ربات آزمایشی', category: 'پشتیبانی' }),
  });
  assert.equal(create.status, 201);
  const created = await create.json();
  assert.equal(created.bot.status, 'draft');
  assert.equal(Object.hasOwn(created.bot, 'tokenEnc'), false);

  const after = await fetch(`${baseUrl}/api/bootstrap`, { headers }).then((response) => response.json());
  assert.equal(after.runtime.demoData, false);
  assert.equal(after.bots.length, 1);
  assert.equal(after.conversations.length, 0);

  const deploy = await fetch(`${baseUrl}/api/bots/${created.bot.id}/deploy`, { method: 'POST', headers });
  assert.equal(deploy.status, 400);

  const saveSettings = await fetch(`${baseUrl}/api/settings`, {
    method: 'PUT',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ publicUrl: 'https://insta.amirrezasalehi.ir', confidence: 85, aiEnabled: true }),
  });
  assert.equal(saveSettings.status, 200);
  const savedSettings = await saveSettings.json();
  assert.equal(savedSettings.runtime.publicUrl, 'https://insta.amirrezasalehi.ir');

  const apiKey = 'sk-test-secret-value-that-must-not-leak';
  const saveKey = await fetch(`${baseUrl}/api/settings/ai-key`, {
    method: 'PUT',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ apiKey }),
  });
  assert.equal(saveKey.status, 200);
  const stateText = await fs.readFile(path.join(dataDirectory, 'telbot-state.json'), 'utf8');
  assert.equal(stateText.includes(apiKey), false);
  const finalState = await fetch(`${baseUrl}/api/bootstrap`, { headers }).then((response) => response.json());
  assert.equal(finalState.settings.aiConfigured, true);
  assert.equal(finalState.settings.aiKeySaved, true);
  assert.equal(JSON.stringify(finalState).includes(apiKey), false);
});
