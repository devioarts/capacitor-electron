// Minimal npm registry for the @devioarts scope: serves this checkout and the
// linked @devioarts/electron as packed tarballs, and redirects everything else to
// npmjs. Lets tests run the real `cap-electron add`, npm install included, against
// versions that are not published yet.
import { execFileSync } from 'child_process';
import { createHash } from 'crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import type { AddressInfo } from 'net';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

type Manifest = { name: string; version: string; dependencies?: Record<string, string> };

export async function startLocalRegistry(): Promise<{ env: Record<string, string>; close: () => void }> {
  const packDir = mkdtempSync(join(tmpdir(), 'cap-electron-registry-'));
  const packages = new Map<string, { manifest: Manifest; tarball: Buffer }>();

  for (const dir of [join(repoRoot, 'node_modules', '@devioarts', 'electron'), repoRoot]) {
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8')) as Manifest;
    // --ignore-scripts: both dist/ folders are already built.
    const [{ filename }] = JSON.parse(execFileSync(
      'npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', packDir],
      { cwd: dir, encoding: 'utf-8', shell: process.platform === 'win32' },
    )) as Array<{ filename: string }>;
    packages.set(manifest.name, { manifest, tarball: readFileSync(join(packDir, filename)) });
  }

  // The checkout links @devioarts/electron by path; consumers get it by version.
  const electron = packages.get('@devioarts/electron')!.manifest;
  const adapter = packages.get('@devioarts/capacitor-electron')!.manifest;
  adapter.dependencies = { ...adapter.dependencies, '@devioarts/electron': electron.version };

  const server = createServer((req, res) => {
    const url = decodeURIComponent(req.url ?? '/');
    const pkg = packages.get(url.slice(1).replace(/\.tgz$/, ''));
    if (!pkg) {
      res.writeHead(302, { Location: `https://registry.npmjs.org${req.url}` }).end();
      return;
    }
    if (url.endsWith('.tgz')) {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(pkg.tarball);
      return;
    }
    const { name, version } = pkg.manifest;
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
      name,
      'dist-tags': { latest: version },
      versions: {
        [version]: {
          ...pkg.manifest,
          dist: {
            tarball: `${origin}/${name}.tgz`,
            integrity: `sha512-${createHash('sha512').update(pkg.tarball).digest('base64')}`,
          },
        },
      },
    }));
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  // A user config file, because shells may drop variables named `npm_config_@scope:registry`.
  const npmrc = join(packDir, '.npmrc');
  writeFileSync(npmrc, `@devioarts:registry=${origin}\n`);

  return {
    env: { npm_config_userconfig: npmrc },
    close: () => {
      server.close();
      rmSync(packDir, { recursive: true, force: true });
    },
  };
}

// `tsx tests/local-registry.ts` keeps it running and prints the environment to use.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { env } = await startLocalRegistry();
  console.log(JSON.stringify(env));
}
