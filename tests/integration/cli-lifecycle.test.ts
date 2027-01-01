import { spawn, spawnSync, type ChildProcess } from 'child_process';
import { once } from 'events';
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { createServer, type AddressInfo } from 'net';
import { tmpdir } from 'os';
import { delimiter, dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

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

  it('works as the electron platform of the Capacitor CLI', () => {
    const root = tempProject();
    installFakeElectronPlugin(root);
    writeJson(join(root, 'capacitor.config.json'), capacitorConfig());
    // As installed by the alias @capacitor-community/electron@npm:@devioarts/capacitor-electron.
    mkdirSync(join(root, 'node_modules', '@capacitor-community'), { recursive: true });
    symlinkSync(repoRoot, join(root, 'node_modules', '@capacitor-community', 'electron'), 'junction');
    const cap = (...args: string[]) => {
      const result = spawnSync(process.execPath, [join(repoRoot, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor'), ...args], {
        cwd: root, encoding: 'utf-8', env: { ...process.env, CI: '1' },
      });
      return `${result.stdout}${result.stderr}`;
    };

    expect(cap('add', 'electron')).toContain('Electron platform already exists');
    expect(cap('sync', 'electron')).toContain('update electron in');
    expect(existsSync(join(root, 'electron', 'app', 'assets', 'app.txt'))).toBe(true);
    expect(readFileSync(join(root, 'electron', 'capacitor-plugins', 'generated', 'main.ts'), 'utf-8')).toContain('ExampleDesktopPlugin');
    expect(readJson(join(root, 'electron', 'capacitor.config.json')).appId).toBe('com.example.desktop');
    // electron/ has no packages here, so both stop at the first check of the run command.
    for (const command of ['run', 'open']) expect(cap(command, 'electron')).toContain('electron binary not found');

    // Without the package's own name there is nothing the hook could run.
    const pkgPath = join(root, 'package.json');
    const scripts = () => readJson(pkgPath).scripts as Record<string, string>;
    expect(scripts()).not.toHaveProperty('capacitor:sync:after');
    mkdirSync(join(root, 'node_modules', '@devioarts'), { recursive: true });
    symlinkSync(repoRoot, join(root, 'node_modules', '@devioarts', 'capacitor-electron'), 'junction');
    cap('add', 'electron');
    expect(scripts()).toMatchObject({ build: 'vite build', 'capacitor:sync:after': expect.stringContaining('capacitor-electron') as string });
    const added = readFileSync(pkgPath, 'utf-8');
    cap('add', 'electron');
    expect(readFileSync(pkgPath, 'utf-8')).toBe(added);

    expect(countOccurrences(cap('sync'), 'sync electron in')).toBe(1);
    const hook = (platform: string) => spawnSync(scripts()['capacitor:sync:after'], {
      cwd: root, encoding: 'utf-8', shell: true, env: { ...process.env, CAPACITOR_PLATFORM_NAME: platform },
    });
    for (const platform of ['ios', 'android']) expect(hook(platform)).toMatchObject({ status: 0, stdout: '', stderr: '' });
    rmSync(join(root, 'electron'), { recursive: true });
    expect(hook('web')).toMatchObject({ status: 0, stdout: '', stderr: '' });

    mkdirSync(join(root, 'electron'));
    writeJson(pkgPath, { name: 'app', scripts: { 'capacitor:sync:after': 'echo mine' } });
    expect(cap('add', 'electron')).toContain('so it was kept');
    expect(scripts()['capacitor:sync:after']).toBe('echo mine');
  });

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

  it('upgrade keeps a copy of an edited main.ts', () => {
    const root = tempProject();
    linkElectronPackage(root);
    const env = { CAPACITOR_CONFIG: JSON.stringify(capacitorConfig()) };
    const electronDir = join(root, 'electron');
    const backups = () => readdirSync(electronDir).filter((name) => name.endsWith('.bak'));
    writeFileSync(join(electronDir, 'main.ts'), '// my code');

    runCli(root, ['upgrade'], env);
    runCli(root, ['upgrade'], env);
    expect(backups()).toHaveLength(1);
    expect(readFileSync(join(electronDir, backups()[0]), 'utf-8')).toBe('// my code');
  });

  it('update accepts dependencies with names npm no longer allows', () => {
    const root = tempProject();
    writeJson(join(root, 'package.json'), { name: 'root-app', version: '1.0.0', dependencies: { JSONStream: '1.3.5' } });
    mkdirSync(join(root, 'node_modules', 'JSONStream'), { recursive: true });
    writeJson(join(root, 'node_modules', 'JSONStream', 'package.json'), { name: 'JSONStream' });
    expect(runCli(root, ['update'], { CAPACITOR_CONFIG: JSON.stringify(capacitorConfig()) })).toContain('No plugins found');
  });

  it.skipIf(process.platform === 'win32')('add can be repeated after a failed npm install', () => {
    const root = tempProject();
    rmSync(join(root, 'electron'), { recursive: true });
    const bin = join(root, 'bin');
    mkdirSync(bin);
    writeFileSync(join(bin, 'npm'), '#!/bin/sh\nexit 1\n');
    chmodSync(join(bin, 'npm'), 0o755);
    const env = { PATH: `${bin}${delimiter}${process.env['PATH']}`, CAPACITOR_CONFIG: JSON.stringify(capacitorConfig()) };
    for (let i = 0; i < 2; i++) expect(() => runCli(root, ['add'], env)).toThrow(/npm install failed/);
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
    // As if it was stopped right after the old files moved away.
    rmSync(join(root, 'tsconfig.electron.json'));
    runCli(root, ['upgrade'], env);
    expect(existsSync(join(root, 'tsconfig.electron.json'))).toBe(true);
    expect(readFileSync(join(root, 'electron.config.ts'), 'utf-8')).toBe(config);
    expect(readdirSync(backup, { recursive: true })).toEqual(files);
  });

  it('kill treats the project path as literal text, not as shell code or a pattern', async () => {
    const parent = tempProject();
    const root = join(parent, '$(touch pwned)a.b');
    const lookalike = join(parent, '$(touch pwned)aXb');
    const sibling = `${root}-two`;
    mkdirSync(join(root, 'electron'), { recursive: true });

    const sleepers: ChildProcess[] = [];
    try {
      for (const dir of [root, lookalike, sibling]) {
        const child = spawn(process.execPath, ['-e', 'console.log(1);setTimeout(() => {}, 60000)', dir]);
        sleepers.push(child);
        await once(child.stdout, 'data');
      }
      // An editor or viewer with a project file open.
      if (process.platform !== 'win32') sleepers.push(spawn('tail', ['-f', '/dev/null', join(root, 'notes.txt')], { stdio: 'ignore' }));
      const [target, ...others] = sleepers;
      const exited = once(target, 'exit');

      expect(runCli(root, ['kill'])).toContain(`killed pid ${target.pid}`);
      await exited;
      for (const other of others) expect(other.exitCode ?? other.signalCode).toBeNull();
      expect(existsSync(join(root, 'pwned'))).toBe(false);
    } finally {
      for (const child of sleepers) child.kill('SIGKILL');
    }
  });

  it('run reads imported config, ignores identical builds and stops both dev server and watcher on exit', async () => {
    const root = tempProject();
    const port = await new Promise<number>((done) => {
      const server = createServer().listen(0, '127.0.0.1', () => {
        const { port: free } = server.address() as AddressInfo;
        server.close(() => done(free));
      });
    });
    const js = (file: string, code: string) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), code); };
    writeJson(join(root, 'package.json'), { name: 'app', scripts: { dev: 'node dev.cjs' } });
    writeJson(join(root, 'electron', 'package.json'), { name: 'app', scripts: { build: 'node build.cjs', watch: 'node wait.cjs' } });
    js('node_modules/envy/package.json', '{"name":"envy","type":"module","main":"index.js"}');
    js('node_modules/envy/index.js', `export const port = ${port};`);
    js('electron.config.ts', "import { port } from 'envy'; export default { dev: { url: `http://127.0.0.1:${port}` } };");
    // Like a dev server that ignores SIGTERM.
    js('dev.cjs', `require('fs').writeFileSync('dev.pid', String(process.pid)); process.on('SIGTERM', () => {}); require('net').createServer().listen(${port}, '127.0.0.1');`);
    js('electron/build.cjs', "const fs = require('fs'); fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/main.cjs', ''); fs.writeFileSync('dist/preload.cjs', '');");
    js('electron/wait.cjs', "require('fs').writeFileSync('watch.pid', String(process.pid)); setTimeout(() => {}, 60000);");
    js('electron/node_modules/electron/cli.js', "console.log('ELECTRON UP'); setInterval(() => { if (require('fs').existsSync('quit')) process.exit(0); }, 100);");

    const run = spawn(process.execPath, [join(repoRoot, 'dist', 'cli', 'run.js')], { cwd: root, env: { ...process.env, CAPACITOR_ROOT_DIR: root } });
    let output = '';
    run.stdout.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    await vi.waitFor(() => expect(output).toContain('ELECTRON UP'), 20_000);
    expect(output).toContain(`Starting dev server (http://127.0.0.1:${port})`);
    const devPid = Number(readFileSync(join(root, 'dev.pid'), 'utf-8'));

    try {
      // The first watch build writes both outputs again after Electron has launched.
      js('electron/dist/main.cjs', '');
      js('electron/dist/preload.cjs', '');
      await new Promise(resolve => setTimeout(resolve, 800));
      expect(output).not.toContain('Restarting Electron');
      expect(readFileSync(join(root, 'electron/dist/.dev-reload'), 'utf-8')).toBe('0');

      js('electron/dist/preload.cjs', 'changed');
      await vi.waitFor(() => expect(output).toContain('reloading renderer'), 3_000);
      js('electron/dist/main.cjs', 'changed');
      await vi.waitFor(() => expect(output.match(/ELECTRON UP/g)).toHaveLength(2), 3_000);
      expect(output.match(/Restarting Electron/g)).toHaveLength(1);
    } finally {
      const exited = once(run, 'exit');
      // Windows has no SIGHUP. Let the Electron stub exit like app.quit().
      if (process.platform === 'win32') js('quit', '');
      else run.kill('SIGHUP');
      await exited;
    }
    const watchPid = Number(readFileSync(join(root, 'electron', 'watch.pid'), 'utf-8'));
    const pids = [devPid, watchPid];
    try {
      await vi.waitFor(() => {
        for (const pid of pids) expect(() => process.kill(pid, 0)).toThrow();
      }, 2_000);
    } finally {
      for (const pid of pids) {
        try { process.kill(pid, 'SIGKILL'); } catch { /* already gone */ }
      }
    }
  }, 30_000);
});
