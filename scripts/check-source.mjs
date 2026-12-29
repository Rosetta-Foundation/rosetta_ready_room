// Build tooling. Compare the filesystem with the compiler's effective configuration,
// including inherited settings and files omitted by exclude patterns.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const strictOptions = [
  'strictNullChecks',
  'noImplicitAny',
  'strictFunctionTypes',
  'strictBindCallApply',
  'strictPropertyInitialization',
  'noImplicitThis',
  'alwaysStrict',
  'useUnknownInCatchVariables',
  'strictBuiltinIteratorReturn',
];
for (const [dir, config] of [
  ['src', 'tsconfig.json'],
  ['browser', 'tsconfig.browser.json'],
  ['public', null],
]) {
  const files = new Set();
  if (config) {
    const shown = JSON.parse(
      execFileSync('tsc', ['--showConfig', '-p', config], { encoding: 'utf8' }),
    );
    const options = shown.compilerOptions;
    if (
      !options.strict ||
      options.allowJs ||
      options.noCheck ||
      strictOptions.some((opt) => options[opt] === false)
    )
      throw Error(config + ' must check strict TypeScript without allowJs');
    for (const file of shown.files) files.add(resolve(file));
  }
  for (const entry of readdirSync(dir, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (entry.isDirectory()) continue;
    const name = join(entry.parentPath, entry.name);
    if (/\.[cm]?jsx?$/i.test(name))
      throw Error('JavaScript application source is prohibited: ' + name);
    if (dir === 'public' && /\.html?$/i.test(name)) {
      // The only executable page entry is the compiled bundle.
      const page = readFileSync(name, 'utf8').replace(
        /<script\s+src=["']\/client\.js["']\s+defer\s*>\s*<\/script>/i,
        '',
      );
      if (/<script\b|\son[a-z]+\s*=|\bjavascript\s*:/i.test(page))
        throw Error('Unexpected script in static page: ' + name);
    }
    if (!/\.[cm]?tsx?$/i.test(name)) continue;
    if (!files.has(resolve(name)))
      throw Error('Source outside compiler coverage: ' + name);
    if (/@ts-(nocheck|ignore)\b/.test(readFileSync(name, 'utf8')))
      throw Error('Remove type checking suppression: ' + name);
  }
}
