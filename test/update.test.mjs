// Compiles the Mac app's update check with its own tests. Skipped where there is no Mac compiler.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url)), swift = process.platform === 'darwin' && spawnSync('xcrun', ['--find', 'swiftc']).status === 0;
test('the update check reads GitHub’s reply correctly', { skip: !swift && 'needs a Mac with Apple’s command line tools' }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'bm-')), exe = path.join(dir, 'update');
  try {
    const built = spawnSync('xcrun', ['swiftc', at('../tools/app/update.swift'), at('./update/main.swift'), '-o', exe], { encoding: 'utf8' }); assert.equal(built.status, 0, built.stderr);
    const run = spawnSync(exe, { encoding: 'utf8' }); assert.equal(run.status, 0, run.stdout + run.stderr);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
