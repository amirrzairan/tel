import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('quick-install entry point and Ubuntu installer have valid Bash syntax', () => {
  for (const file of ['install.sh', 'install-from-github.sh', 'deploy/install.sh']) {
    const result = spawnSync('bash', ['-n', path.join(root, file)], { encoding: 'utf8' });
    assert.equal(result.status, 0, `${file}: ${result.stderr || 'bash -n failed'}`);
  }
});
