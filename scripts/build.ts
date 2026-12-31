#!/usr/bin/env tsx
import { execSync } from 'node:child_process';
import { rm, mkdir, copyFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { build } from 'esbuild';

const root = resolve('.');

console.log('→ clean dist/');
await rm(join(root, 'dist'), { recursive: true, force: true });
await mkdir(join(root, 'dist'), { recursive: true });

// Full JS + declaration emit (ESM) for everything under src/shared and
// src/adapter, mirroring src/ 1:1 into dist/ — same approach as
// @devioarts/electron's own build (plain tsc, no bundler for library code).
// This matters specifically for src/adapter/main: index.ts side-effect-imports
// 16 plugin files that esbuild would silently drop if only entry points were
// compiled without `bundle: true`.
console.log('→ shared + adapter (tsc)');
execSync('tsc -p tsconfig.json', { stdio: 'inherit', cwd: root });

console.log('→ shared types + plugin-settings (esbuild CJS)');
await build({
  entryPoints: [join(root, 'src', 'shared', 'types.ts')],
  outfile: join(root, 'dist', 'shared', 'types.cjs'),
  bundle: false,
  platform: 'neutral',
  format: 'cjs',
});
await build({
  entryPoints: [join(root, 'src', 'shared', 'plugin-settings.ts')],
  outfile: join(root, 'dist', 'shared', 'plugin-settings.cjs'),
  bundle: false,
  platform: 'neutral',
  format: 'cjs',
});

console.log('→ CLI scripts (esbuild ESM)');
const cliEntries = ['index', 'add', 'copy', 'prepare', 'update', 'sync', 'run', 'open', 'build', 'scripts', 'kill', 'upgrade'].map(
  (n) => join(root, 'src', 'cli', `${n}.ts`),
);
await build({
  entryPoints: cliEntries,
  outdir: join(root, 'dist', 'cli'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  packages: 'external',
  sourcemap: true,
});

console.log('→ electron-init.js (copy)');
await copyFile(
  join(root, 'templates', 'electron', 'electron-init.js'),
  join(root, 'dist', 'electron-init.js'),
);

// templates/ itself is not copied anywhere — it's published as-is via
// package.json's `files` field (a real project directory, not a build artifact).

console.log('✓ done');
