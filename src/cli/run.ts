#!/usr/bin/env node
// cap-electron run — full dev workflow with hot-reload:
//   • reads dev URL from electron.config.ts (project root) → dev.url (fallback localhost:5173)
//   • starts npm run dev in project root if dev server isn't running yet
//   • builds + watches electron sources via esbuild
//   • waits for dev server, then launches Electron
//   • auto-restarts Electron when main.cjs changes (main process rebuild)
//   • signals renderer reload when preload.cjs changes (via dist/.dev-reload)

import * as fs from 'fs';
import * as net from 'net';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { execFileSync, spawn, type ChildProcess } from 'child_process';
import { detectPackageManager } from './pm.js';
import { loadElectronConfig } from './electron-config-loader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const marker = `${path.sep}node_modules${path.sep}`;
const markerIdx = __dirname.indexOf(marker);
const capacitorRoot = process.env['CAPACITOR_ROOT_DIR']
  ?? (markerIdx >= 0 ? __dirname.slice(0, markerIdx) : process.cwd());
const electronDir = path.join(capacitorRoot, 'electron');

if (!fs.existsSync(electronDir)) {
  console.error('[cap-electron] electron/ not found — run: npx cap-electron add');
  process.exit(1);
}

if (!fs.existsSync(path.join(electronDir, 'package.json'))) {
  console.error('[cap-electron] electron/package.json not found — electron/ is incomplete. Recreate it with: npx cap-electron add');
  process.exit(1);
}

const { url: devUrl, host, port } = await readDevUrl();

const children: ChildProcess[] = [];
let electronProc: ChildProcess | null = null;
const watchers: fs.FSWatcher[] = [];
let devServerOurs = false; // true = we started it, false = it was already running
let cleanupPromise: Promise<void> | null = null;

// Kill entire process group (pid < 0) so grandchildren (esbuild, vite) die too.
// Windows cannot signal POSIX process groups, so use taskkill /T there instead.
function killGroup(child: ChildProcess, signal: NodeJS.Signals = 'SIGTERM'): void {
  if (child.pid == null) return;
  // Killing Chromium helpers first can crash the Linux GPU process during a restart.
  if (process.platform === 'linux' && child === electronProc && signal === 'SIGTERM') {
    child.kill(signal);
    return;
  }
  if (process.platform === 'win32') {
    if (child.exitCode !== null || child.signalCode !== null) return;
    try {
      const args = ['/PID', String(child.pid), '/T'];
      // Stop the whole dev tool tree before npm exits and taskkill loses its descendants.
      if (child !== electronProc || signal === 'SIGKILL') args.push('/F');
      execFileSync('taskkill', args, { stdio: 'ignore' });
    } catch {
      try { child.kill(signal); } catch { /* ignore */ }
    }
    return;
  }
  try { process.kill(-child.pid, signal); } catch { try { child.kill(signal); } catch { /* ignore */ } }
}

function isAlive(child: ChildProcess): boolean {
  if (child.pid == null) return false;
  try { process.kill(child.pid, 0); return true; } catch { return false; }
}

// Stopping Electron triggers a second exitCleanly(); it has to wait for the same cleanup,
// or the process exits before a dev server that ignores SIGTERM gets SIGKILL.
function cleanup(): Promise<void> {
  cleanupPromise ??= stopChildren();
  return cleanupPromise;
}

async function stopChildren(): Promise<void> {
  for (const w of watchers) try { w.close(); } catch { /* ignore */ }
  try { fs.rmSync(path.join(electronDir, 'dist', '.dev-reload'), { force: true }); } catch { /* ignore */ }

  if (children.length === 0) return;

  if (devServerOurs) {
    console.log('[cap-electron] Stopping dev server (started by this session)...');
  }

  // Phase 1: graceful SIGTERM to all spawned process groups
  for (const child of children) killGroup(child, 'SIGTERM');

  // Phase 2: wait up to 3 s for graceful shutdown
  const deadline = Date.now() + 3_000;
  while (Date.now() < deadline && children.some(isAlive)) {
    await new Promise<void>(r => setTimeout(r, 100));
  }

  // Phase 3: SIGKILL survivors + any grandchildren still in the process group
  for (const child of children) killGroup(child, 'SIGKILL');
}

async function exitCleanly(code: number): Promise<never> {
  await cleanup();
  process.exit(code);
}

process.on('SIGINT',  () => { void exitCleanly(0); });
process.on('SIGTERM', () => { void exitCleanly(0); });
// Closing the terminal window; the children run in their own process groups and don't get it.
process.on('SIGHUP',  () => { void exitCleanly(0); });

function quoteWindowsArg(value: string): string {
  if (/^[A-Za-z0-9_./:@+-]+$/.test(value)) return value;
  if (value.length === 0) return '""';
  const escaped = value
    .replace(/(\\*)"/g, '$1$1\\"')
    .replace(/\\+$/g, '$&$&');
  return `"${escaped}"`;
}

function findNpmCli(): string | null {
  const candidates = [
    process.env['npm_execpath'],
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ].filter((p): p is string => typeof p === 'string' && p.endsWith('npm-cli.js'));

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function npmCommand(args: string[], env: NodeJS.ProcessEnv): { cmd: string; args: string[] } {
  const npmCli = findNpmCli();
  if (npmCli) return { cmd: process.execPath, args: [npmCli, ...args] };
  if (process.platform === 'win32') return windowsShellCommand('npm', args, env);
  return { cmd: 'npm', args };
}

// On Windows, pnpm/yarn/bun may be .cmd shims. Node spawn() cannot execute those
// directly without a shell, but spawn(..., { shell: true, args }) triggers DEP0190
// on Node 24. npm is handled above via npm-cli.js to avoid cmd.exe and its
// "Terminate batch job" Ctrl+C prompt; this wrapper is only a fallback for other
// bare package-manager commands.
function windowsShellCommand(cmd: string, args: string[], env: NodeJS.ProcessEnv): { cmd: string; args: string[] } {
  return {
    cmd: env['ComSpec'] ?? env['COMSPEC'] ?? 'cmd.exe',
    args: ['/d', '/c', [cmd, ...args.map(quoteWindowsArg)].join(' ')],
  };
}

function spawnTarget(cmd: string, args: string[], env: NodeJS.ProcessEnv): { cmd: string; args: string[] } {
  if (cmd === 'npm') return npmCommand(args, env);
  if (process.platform !== 'win32') return { cmd, args };
  // Absolute/relative paths, including process.execPath and electron/cli.js, are
  // real executables or scripts and should not be re-wrapped through cmd.exe.
  if (path.isAbsolute(cmd) || cmd.includes('/') || cmd.includes('\\')) return { cmd, args };
  return windowsShellCommand(cmd, args, env);
}

function runNpmScript(script: string, cwd: string): void {
  const target = npmCommand(['run', script], process.env);
  execFileSync(target.cmd, target.args, { cwd, stdio: 'inherit' });
}

// Spawn in its own process group so we can kill the whole tree later.
function spawnGroup(cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = process.env): ChildProcess {
  const target = spawnTarget(cmd, args, env);
  const checkSandbox = process.platform === 'linux' && args[0] === electronCli;
  const child = spawn(target.cmd, target.args, {
    cwd,
    stdio: checkSandbox ? ['inherit', 'inherit', 'pipe'] : 'inherit',
    // detached gives us a POSIX process group on macOS/Linux. On Windows it can
    // open a separate console window; taskkill /T handles cleanup there instead.
    detached: process.platform !== 'win32',
    env,
  });
  child.stderr?.on('data', (chunk: Buffer) => {
    process.stderr.write(chunk);
    if (/FATAL:sandbox\/linux|No usable sandbox|SUID sandbox helper/.test(chunk.toString())) {
      console.error('[cap-electron] On Ubuntu, use ELECTRON_OVERRIDE_DIST_PATH with a matching Electron installation and its AppArmor profile. See the Linux setup in the README.');
    }
  });
  child.on('error', (err) => {
    console.error(`[cap-electron] Failed to start "${cmd}": ${err.message}`);
    void exitCleanly(1);
  });
  children.push(child);
  return child;
}

// Before anything starts: it exits when Electron is missing.
const electronCli = findElectronCli(electronDir, capacitorRoot);

// ── 1. Dev server ─────────────────────────────────────────────────────────────

const pm = detectPackageManager(capacitorRoot);
const devRunning = await isPortOpen(host, port);

if (!devRunning) {
  console.log(`[cap-electron] Starting dev server (${devUrl})...`);
  devServerOurs = true;
  spawnGroup(pm, ['run', 'dev'], capacitorRoot, { ...process.env, APP_PLATFORM: 'electron' });
} else {
  console.log(`[cap-electron] Dev server already running on ${devUrl} — will not stop it on exit.`);
}

// ── 2. Electron initial build + watch ─────────────────────────────────────────

const mainCjs = path.join(electronDir, 'dist', 'main.cjs');
const preloadCjs = path.join(electronDir, 'dist', 'preload.cjs');
let mainBundle: Buffer;
let preloadBundle: Buffer;
try {
  runNpmScript('build', electronDir);
  // esbuild --watch rewrites both bundles on startup, even when nothing changed.
  mainBundle = fs.readFileSync(mainCjs);
  preloadBundle = fs.readFileSync(preloadCjs);
} catch {
  console.error('[cap-electron] Electron source compilation failed.');
  await exitCleanly(1);
}
spawnGroup('npm', ['run', 'watch'], electronDir);

// ── 3. Wait for dev server ────────────────────────────────────────────────────

if (!devRunning) {
  console.log(`[cap-electron] Waiting for dev server on ${devUrl}...`);
  await waitForPort(host, port, 60_000);
}

// ── 4. Launch Electron ────────────────────────────────────────────────────────

// Create the reload-signal file before Electron starts so main.ts can watch it immediately.
const reloadSignal = path.join(electronDir, 'dist', '.dev-reload');
try {
  fs.writeFileSync(reloadSignal, '0');
} catch (e) {
  console.error(`[cap-electron] Failed to create reload signal file: ${e instanceof Error ? e.message : String(e)}`);
  await exitCleanly(1);
}

let intentionalRestart = false;

function launchElectron(restart = false): void {
  console.log(restart
    ? '[cap-electron] Restarting Electron...'
    : '[cap-electron] Launching Electron...'
  );
  // From the project root: electron.config.ts paths (icon, splash, tray) are relative to it.
  electronProc = spawnGroup(process.execPath, [electronCli, mainCjs], capacitorRoot);
  electronProc.on('exit', (code) => {
    if (intentionalRestart) {
      intentionalRestart = false;
      launchElectron(true);
    } else {
      void exitCleanly(code ?? 0);
    }
  });
}

launchElectron();

// ── 5. Hot-reload watchers ────────────────────────────────────────────────────

let changeTimer: ReturnType<typeof setTimeout> | undefined;

function scheduleUpdate(): void {
  clearTimeout(changeTimer);
  changeTimer = setTimeout(() => {
    if (cleanupPromise) return;
    try {
      const main = fs.readFileSync(mainCjs);
      const preload = fs.readFileSync(preloadCjs);
      const restart = !main.equals(mainBundle);
      const reload = !preload.equals(preloadBundle);
      mainBundle = main;
      preloadBundle = preload;

      // A restart also loads the latest preload.
      if (intentionalRestart) return;
      if (restart) {
        console.log('[cap-electron] main.cjs changed — restarting Electron...');
        intentionalRestart = true;
        if (electronProc) killGroup(electronProc);
      } else if (reload) {
        console.log('[cap-electron] preload.cjs changed — reloading renderer...');
        fs.writeFileSync(reloadSignal, Date.now().toString());
      }
    } catch (e) {
      console.error(`[cap-electron] Failed to apply build changes: ${e instanceof Error ? e.message : String(e)}`);
    }
  }, 400);
}

try {
  watchers.push(fs.watch(mainCjs, scheduleUpdate));
  watchers.push(fs.watch(preloadCjs, scheduleUpdate));
} catch (e) {
  console.error(`[cap-electron] Failed to watch build output files: ${e instanceof Error ? e.message : String(e)}`);
  await exitCleanly(1);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function findElectronCli(electronDir: string, capacitorRoot: string): string {
  const local   = path.join(electronDir,    'node_modules', 'electron', 'cli.js');
  const hoisted = path.join(capacitorRoot,  'node_modules', 'electron', 'cli.js');
  if (fs.existsSync(local))   return local;
  if (fs.existsSync(hoisted)) return hoisted;
  console.error('[cap-electron] electron binary not found — run npm install in electron/');
  process.exit(1);
}

async function readDevUrl(): Promise<{ url: string; host: string; port: number }> {
  try {
    const config = await loadElectronConfig(capacitorRoot);
    const dev = config['dev'] as Record<string, unknown> | undefined;
    const url = dev?.['url'] as string | undefined;
    if (url) {
      const parsed = new URL(url);
      const port = parseInt(parsed.port) || (parsed.protocol === 'https:' ? 443 : 80);
      return { url, host: parsed.hostname, port };
    }
  } catch { /* fall through */ }
  return { url: 'http://localhost:5173', host: 'localhost', port: 5173 };
}

function isPortOpen(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(1500);
    socket.on('connect',  () => { socket.destroy(); resolve(true); });
    socket.on('error',    () => resolve(false));
    socket.on('timeout',  () => { socket.destroy(); resolve(false); });
  });
}

async function waitForPort(host: string, port: number, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPortOpen(host, port)) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  console.error(`[cap-electron] Timed out waiting for dev server on port ${port}.`);
  await exitCleanly(1);
}
