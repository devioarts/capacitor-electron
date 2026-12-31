import { spawn, spawnSync, type ChildProcess } from 'child_process';
import { once } from 'events';
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { delimiter, dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const cliEntry = join(repoRoot, 'dist', 'cli', 'index.js');

const tempDirs: string[] = [];

beforeAll(() => {
  if (!existsSync(cliEntry)) {
    throw new Error('CLI integration tests require a built dist/. Run `npm run build` before `npm run test:integration`.');
  }
});

afterEach(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
  tempDirs.length = 0;
});

function tempProject(): string {
  const root = mkdtempSync(join(tmpdir(), 'cap-electron-cli-'));
  tempDirs.push(root);
  mkdirSync(join(root, 'electron', 'capacitor-plugins', 'generated'), { recursive: true });
  mkdirSync(join(root, 'src'), { recursive: true });
  mkdirSync(join(root, 'www', 'assets'), { recursive: true });

  writeJson(join(root, 'package.json'), {
    name: 'root-app',
    version: '1.2.3',
    description: 'Root app used by cap-electron CLI integration tests',
    license: 'MIT',
    scripts: { build: 'vite build' },
    dependencies: {},
  });
  writeJson(join(root, 'electron', 'package.json'), {
    name: 'old-electron-app',
    version: '0.0.1',
    type: 'module',
    scripts: { build: 'electron-builder' },
  });
  writeJson(join(root, 'electron', 'package-lock.json'), {
    name: 'old-electron-app',
    version: '0.0.1',
    lockfileVersion: 3,
    packages: {
      '': { name: 'old-electron-app', version: '0.0.1', license: 'UNLICENSED' },
    },
  });
  writeJson(join(root, 'electron', 'capacitor.config.json'), { webDir: 'www' });
  writeFileSync(join(root, 'index.html'), '<html><body class="root"><div id="root"></div></body></html>\n');
  writeFileSync(join(root, 'src', 'vite-env.d.ts'), '/// <reference types="vite/client" />\n');
  writeFileSync(join(root, 'www', 'index.html'), '<html><body class="app"><main>web app</main></body></html>\n');
  writeFileSync(join(root, 'www', 'assets', 'app.txt'), 'asset copied by cap-electron copy\n');

  return root;
}

function installFakeElectronPlugin(root: string): void {
  const pluginRoot = join(root, 'node_modules', '@example', 'desktop-plugin');
  mkdirSync(join(pluginRoot, 'electron', 'dist'), { recursive: true });
  writeJson(join(pluginRoot, 'package.json'), {
    name: '@example/desktop-plugin',
    version: '1.0.0',
    capacitor: { electron: { src: 'electron' } },
  });
  writeFileSync(
    join(pluginRoot, 'electron', 'dist', 'plugin-settings.js'),
    [
      'module.exports.pluginSettings = {',
      "  pluginClass: 'ExampleDesktopPlugin',",
      "  pluginMethods: ['echo', 'ping'],",
      "  pluginEvents: ['stateChanged'],",
      "  configSections: ['ExampleDesktopPlugin'],",
      '};',
      '',
    ].join('\n'),
  );

  const pkg = readJson(join(root, 'package.json'));
  pkg.dependencies = {
    ...(pkg.dependencies as Record<string, string>),
    '@example/desktop-plugin': '1.0.0',
  };
  writeJson(join(root, 'package.json'), pkg);
}

function capacitorConfig(): Record<string, unknown> {
  return {
    appId: 'com.example.desktop',
    appName: 'Example Desktop',
    webDir: 'www',
    // Electron's own settings (browserWindow, ui, security, ...) live in
    // electron.config.ts now, not here — only other plugins' declared
    // configSections still round-trip through capacitor.config.json.
    plugins: {
      ExampleDesktopPlugin: { enabled: true, mode: 'test' },
    },
  };
}

function runCli(root: string, args: string[], extraEnv: Record<string, string> = {}): string {
  const result = spawnSync(
    process.execPath,
    [cliEntry, ...args],
    {
      cwd: root,
      encoding: 'utf-8',
      env: {
        ...process.env,
        CAPACITOR_ROOT_DIR: root,
        ...extraEnv,
      },
    },
  );
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  if (result.status !== 0) {
    throw new Error(`cap-electron ${args.join(' ')} failed with exit code ${result.status}\n${output}`);
  }
  return output;
}

function readJson(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(file, 'utf-8')) as Record<string, unknown>;
}

function writeJson(file: string, value: unknown): void {
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

function countOccurrences(value: string, pattern: string): number {
  return value.split(pattern).length - 1;
}

describe('cap-electron CLI lifecycle', () => {
  it('adds npm scripts without overwriting existing commands and is idempotent', () => {
    const root = tempProject();
    const pkgPath = join(root, 'package.json');
    const pkg = readJson(pkgPath);
    pkg.scripts = {
      ...(pkg.scripts as Record<string, string>),
      'electron:copy': 'custom-copy',
    };
    writeJson(pkgPath, pkg);

    const first = runCli(root, ['scripts']);
    const afterFirst = readJson(pkgPath).scripts as Record<string, string>;
    expect(first).toContain('Added scripts');
    expect(afterFirst['electron:copy']).toBe('custom-copy');
    expect(afterFirst['electron:sync']).toBe('cap-electron sync');
    expect(afterFirst['electron:open']).toBe('cap-electron open');

    const serialized = readFileSync(pkgPath, 'utf-8');
    const second = runCli(root, ['scripts']);
    expect(second).toContain('Already present');
    expect(readFileSync(pkgPath, 'utf-8')).toBe(serialized);
  });

  it('copies built web assets into electron/app and injects one production bootstrap script', () => {
    const root = tempProject();
    mkdirSync(join(root, 'electron', 'app'), { recursive: true });
    writeFileSync(join(root, 'electron', 'app', 'stale.txt'), 'old build output');
    writeFileSync(
      join(root, 'www', 'index.html'),
      '<html><head><script src="/assets/electron-init-stale.js"></script></head><body><main>fresh</main></body></html>',
    );

    const output = runCli(root, ['copy']);
    const appIndex = readFileSync(join(root, 'electron', 'app', 'index.html'), 'utf-8');

    expect(output).toContain('copy electron');
    expect(existsSync(join(root, 'electron', 'app', 'stale.txt'))).toBe(false);
    expect(existsSync(join(root, 'electron', 'app', 'assets', 'app.txt'))).toBe(true);
    expect(existsSync(join(root, 'electron', 'app', 'electron-init.js'))).toBe(true);
    expect(countOccurrences(appIndex, '<script src="/electron-init.js"></script>')).toBe(1);
    expect(appIndex).not.toContain('electron-init-stale.js');
    expect(appIndex).toContain('<body>\n    <script src="/electron-init.js"></script>');
  });

  it('updates generated registries, globals, project bootstrap, config, and Electron asset copies', () => {
    const root = tempProject();
    installFakeElectronPlugin(root);

    runCli(root, ['update'], {
      CAPACITOR_CONFIG: JSON.stringify(capacitorConfig()),
    });

    const preloadAuto = readFileSync(join(root, 'electron', 'capacitor-plugins', 'generated', 'preload.ts'), 'utf-8');
    const mainAuto = readFileSync(join(root, 'electron', 'capacitor-plugins', 'generated', 'main.ts'), 'utf-8');
    const rootIndex = readFileSync(join(root, 'index.html'), 'utf-8');
    const viteEnv = readFileSync(join(root, 'src', 'vite-env.d.ts'), 'utf-8');
    const electronConfig = readJson(join(root, 'electron', 'capacitor.config.json'));

    expect(preloadAuto).toContain('"ExampleDesktopPlugin"');
    expect(preloadAuto).toContain('"echo"');
    expect(preloadAuto).toContain('"stateChanged"');
    expect(mainAuto).toContain('import { ExampleDesktopPlugin } from "@example/desktop-plugin/electron";');
    expect(mainAuto).toContain('registerPlugin("ExampleDesktopPlugin"');
    expect(countOccurrences(rootIndex, '<script src="/electron-init.js"></script>')).toBe(1);
    expect(viteEnv.startsWith('/// <reference types="@devioarts/electron" />\n')).toBe(true);
    expect(existsSync(join(root, 'public', 'electron-init.js'))).toBe(true);
    expect(electronConfig).toMatchObject({
      appId: 'com.example.desktop',
      appName: 'Example Desktop',
      webDir: 'www',
      plugins: {
        ExampleDesktopPlugin: { enabled: true, mode: 'test' },
      },
    });

    runCli(root, ['update'], {
      CAPACITOR_CONFIG: JSON.stringify(capacitorConfig()),
    });

    expect(countOccurrences(readFileSync(join(root, 'index.html'), 'utf-8'), '<script src="/electron-init.js"></script>')).toBe(1);
    expect(countOccurrences(readFileSync(join(root, 'src', 'vite-env.d.ts'), 'utf-8'), '@devioarts/electron')).toBe(1);
  });

  it('sync --all composes copy, update, and package metadata synchronization', () => {
    const root = tempProject();

    const output = runCli(root, ['sync', '--all'], {
      CAPACITOR_CONFIG: JSON.stringify(capacitorConfig()),
    });

    const electronPackage = readJson(join(root, 'electron', 'package.json'));
    const electronLock = readJson(join(root, 'electron', 'package-lock.json'));

    expect(output).toContain('copy electron');
    expect(output).toContain('update electron');
    expect(output).toContain('sync electron');
    expect(existsSync(join(root, 'electron', 'app', 'index.html'))).toBe(true);
    expect(readJson(join(root, 'electron', 'capacitor.config.json'))).toMatchObject({
      appId: 'com.example.desktop',
      appName: 'Example Desktop',
    });
    expect(electronPackage).toMatchObject({
      name: 'root-app',
      productName: 'Example Desktop',
      version: '1.2.3',
      license: 'MIT',
    });
    expect(electronLock).toMatchObject({
      name: 'root-app',
      version: '1.2.3',
      packages: {
        '': { name: 'root-app', version: '1.2.3', license: 'MIT' },
      },
    });
  });

  it('sync still runs update when the copy step cannot find a built web directory', () => {
    const root = tempProject();
    rmSync(join(root, 'www'), { recursive: true, force: true });

    const output = runCli(root, ['sync'], {
      CAPACITOR_CONFIG: JSON.stringify(capacitorConfig()),
    });

    expect(output).toContain('copy step failed');
    expect(output).toContain('update electron');
    expect(existsSync(join(root, 'electron', 'capacitor.config.json'))).toBe(true);
    expect(existsSync(join(root, 'electron', 'app'))).toBe(false);
  });

  it.each(['.', '..', '/', 'electron', 'electron/app', 'electron/app/nested', 'src'])(
    'copy rejects webDir %j and keeps the existing electron/app',
    (webDir) => {
      const root = tempProject();
      const nested = join(root, 'electron', 'app', 'nested');
      mkdirSync(nested, { recursive: true });
      writeFileSync(join(nested, 'index.html'), 'keep');
      writeFileSync(join(root, 'electron', 'app', 'index.html'), 'keep');

      expect(() => runCli(root, ['copy'], { CAPACITOR_WEB_DIR: resolve(root, webDir) })).toThrow(/invalid webDir|must contain index\.html/);
      expect(readFileSync(join(nested, 'index.html'), 'utf-8')).toBe('keep');
    },
  );

  it('copy still accepts a web dir outside the project root', () => {
    const root = tempProject();
    const web = join(tempProject(), 'www');

    runCli(root, ['copy'], { CAPACITOR_WEB_DIR: web });

    expect(existsSync(join(root, 'electron', 'app', 'assets', 'app.txt'))).toBe(true);
  });

  // The real @devioarts/electron templates, without an npm install.
  function linkElectronPackage(root: string): void {
    mkdirSync(join(root, 'electron', 'node_modules', '@devioarts'), { recursive: true });
    symlinkSync(join(repoRoot, 'node_modules', '@devioarts', 'electron'), join(root, 'electron', 'node_modules', '@devioarts', 'electron'), 'junction');
  }

  it('upgrade --all adds missing nested files and never replaces configs or package fields', () => {
    const root = tempProject();
    linkElectronPackage(root);
    const env = { CAPACITOR_CONFIG: JSON.stringify(capacitorConfig()) };
    writeFileSync(join(root, 'electron.config.ts'), 'export default {}; // mine\n');
    writeJson(join(root, 'electron', 'package.json'), {
      name: 'mine', version: '5.0.0', author: 'Me', custom: { a: 1 }, scripts: { mine: 'x' },
    });

    runCli(root, ['upgrade', '--all'], env);

    expect(existsSync(join(root, 'electron', 'user', 'menu', 'app.ts'))).toBe(true);
    expect(readFileSync(join(root, 'electron.config.ts'), 'utf-8')).toContain('// mine');
    const pkg = readJson(join(root, 'electron', 'package.json'));
    expect(pkg).toMatchObject({ name: 'mine', version: '5.0.0', author: 'Me', custom: { a: 1 }, scripts: { mine: 'x' } });
    expect(pkg['homepage']).toBeUndefined();

    writeFileSync(join(root, 'electron', 'user', 'menu', 'app.ts'), '// my menu');
    runCli(root, ['upgrade', '--all'], env);
    expect(readFileSync(join(root, 'electron', 'user', 'menu', 'app.ts'), 'utf-8')).toBe('// my menu');
    expect(readJson(join(root, 'electron', 'package.json'))).toEqual(pkg);
  });

  // The stub npm is a shell script.
  it.skipIf(process.platform === 'win32')('upgrade converts a 0.3 project, also after a failed npm install', () => {
    const root = tempProject();
    linkElectronPackage(root);
    mkdirSync(join(root, 'electron', 'src', 'system', 'static'), { recursive: true });
    mkdirSync(join(root, 'electron', 'src', 'user'), { recursive: true });
    writeFileSync(join(root, 'electron', 'src', 'user', 'shortcuts.ts'), '// my shortcuts');
    writeFileSync(join(root, 'electron', 'main.ts'), '// 0.3 main');
    writeFileSync(join(root, 'src', 'electron.d.ts'), '/// <reference types="@devioarts/capacitor-electron/globals" />\n');
    const pkgBefore = readFileSync(join(root, 'electron', 'package.json'), 'utf-8');

    const bin = join(root, 'bin');
    mkdirSync(bin);
    const stubNpm = (code: number) => {
      writeFileSync(join(bin, 'npm'), `#!/bin/sh\nexit ${code}\n`);
      chmodSync(join(bin, 'npm'), 0o755);
    };
    const env = {
      PATH: `${bin}${delimiter}${process.env['PATH']}`,
      CAPACITOR_CONFIG: JSON.stringify({ ...capacitorConfig(), plugins: { Electron: { app: { serveMode: 'protocol' } } } }),
    };

    stubNpm(1);
    expect(() => runCli(root, ['upgrade'], env)).toThrow(/npm install failed/);
    expect(readFileSync(join(root, 'electron', 'main.ts'), 'utf-8')).toBe('// 0.3 main');

    stubNpm(0);
    const output = runCli(root, ['upgrade'], env);
    const backup = join(root, 'electron-0.3-backup');
    expect(output).toContain('user/shortcuts.ts');
    expect(readFileSync(join(backup, 'package.json'), 'utf-8')).toBe(pkgBefore);
    expect(readFileSync(join(backup, 'src', 'user', 'shortcuts.ts'), 'utf-8')).toBe('// my shortcuts');
    expect(existsSync(join(root, 'electron', 'src'))).toBe(false);
    expect(readFileSync(join(root, 'electron', 'main.ts'), 'utf-8')).toContain('bootstrapAppIdentity(config);');
    expect(readFileSync(join(root, 'electron.config.ts'), 'utf-8')).toMatch(/userDataName: "old-electron-app"[^]*scheme: "capacitor-electron"/);
    expect(readFileSync(join(root, 'src', 'electron.d.ts'), 'utf-8')).toBe('/// <reference types="@devioarts/electron" />\n');

    const config = readFileSync(join(root, 'electron.config.ts'), 'utf-8');
    const files = readdirSync(backup, { recursive: true });
    runCli(root, ['upgrade'], env);
    expect(readFileSync(join(root, 'electron.config.ts'), 'utf-8')).toBe(config);
    expect(readdirSync(backup, { recursive: true })).toEqual(files);
  });

  it('kill treats the project path as literal text, not as shell code or a pattern', async () => {
    const parent = tempProject();
    const root = join(parent, '$(touch pwned)a.b');
    const lookalike = join(parent, '$(touch pwned)aXb');
    mkdirSync(join(root, 'electron'), { recursive: true });

    const sleepers: ChildProcess[] = [];
    try {
      for (const dir of [root, lookalike]) {
        const child = spawn(process.execPath, ['-e', 'console.log(1);setTimeout(() => {}, 60000)', dir]);
        sleepers.push(child);
        await once(child.stdout, 'data');
      }
      const [target, other] = sleepers;
      const exited = once(target, 'exit');

      expect(runCli(root, ['kill'])).toContain(`killed pid ${target.pid}`);
      await exited;
      expect(other.exitCode ?? other.signalCode).toBeNull();
      expect(existsSync(join(root, 'pwned'))).toBe(false);
    } finally {
      for (const child of sleepers) child.kill('SIGKILL');
    }
  });
});
