import { spawn } from 'child_process';
import { once } from 'events';
import { existsSync, rmSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { startLocalRegistry } from '../local-registry.js';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const playgroundRoot = join(repoRoot, 'playground');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';

await run(npm, ['run', 'build'], repoRoot);

if (!existsSync(join(playgroundRoot, 'node_modules'))) {
  await run(npm, ['ci'], playgroundRoot);
}

await run(npm, ['run', 'build'], playgroundRoot);

const registry = await startLocalRegistry();
try {
  const electronDir = join(playgroundRoot, 'electron');
  if (!existsSync(join(electronDir, 'package.json'))) {
    await run(npx, ['cap-electron', 'add'], playgroundRoot, registry.env);
  } else {
    // Drop the previous run's packed copies so the current sources get tested.
    for (const stale of ['package-lock.json', 'node_modules/.package-lock.json', 'node_modules/@devioarts']) {
      rmSync(join(electronDir, stale), { recursive: true, force: true });
    }
    await run(npm, ['install'], electronDir, registry.env);
    await run(npx, ['cap-electron', 'upgrade'], playgroundRoot);
  }
} finally {
  registry.close();
}

await run(npx, ['cap-electron', 'sync', '--all'], playgroundRoot);
await run(npx, ['cap-electron', 'prepare'], playgroundRoot);

// Asynchronous, because the registry above serves npm from this same process.
async function run(command: string, args: string[], cwd: string, env: Record<string, string> = {}): Promise<void> {
  console.log(`[e2e:prepare] ${command} ${args.join(' ')}`);
  const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: 'inherit' });
  const [code] = await once(child, 'exit') as [number | null];
  if (code !== 0) throw new Error(`${command} ${args.join(' ')} failed with exit code ${code}`);
}
