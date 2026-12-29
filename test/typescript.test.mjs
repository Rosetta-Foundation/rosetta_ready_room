import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, delimiter } from 'node:path';
import test from 'node:test';

test('both projects reject untyped or unchecked application modules', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'room-types-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const file = (name, data) => writeFileSync(join(cwd, name), data);
  for (const dir of ['src', 'browser', 'public']) mkdirSync(join(cwd, dir));
  for (const name of ['tsconfig.json', 'tsconfig.browser.json'])
    file(name, readFileSync(name));
  file('src/main.ts', 'export {}');
  file('browser/main.ts', 'export {}');
  const check = () =>
    spawnSync(process.execPath, [resolve('scripts/check-source.mjs')], {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: resolve('node_modules/.bin') + delimiter + process.env.PATH,
      },
    });
  file('public/index.html', '<script src="/client.js" defer></script>');
  const valid = check();
  assert.equal(valid.status, 0, valid.stderr);
  for (const name of [
    'browser/ui.jsx',
    'public/client.js',
    'src/session.cjs',
    'browser/page.mjs',
  ]) {
    file(name, '');
    assert.match(check().stderr, /JavaScript application source/);
    rmSync(join(cwd, name));
  }
  file('public/index.html', '<script>run()</script>');
  assert.match(check().stderr, /Unexpected script/);
  rmSync(join(cwd, 'public/index.html'));
  file('browser/draft.ts', '// @ts-nocheck');
  assert.match(check().stderr, /suppression/);
  file('browser/draft.ts', 'export {}');
  const config = JSON.parse(readFileSync('tsconfig.browser.json', 'utf8'));
  file(
    'tsconfig.browser.json',
    JSON.stringify({ ...config, exclude: ['browser/draft.ts'] }),
  );
  assert.match(check().stderr, /outside compiler coverage/);
  for (const setting of [
    { strict: false },
    { strictNullChecks: false },
    { allowJs: true },
    { noCheck: true },
  ]) {
    file(
      'tsconfig.browser.json',
      JSON.stringify({
        ...config,
        compilerOptions: { ...config.compilerOptions, ...setting },
      }),
    );
    assert.match(check().stderr, /must check strict TypeScript/);
  }
});
