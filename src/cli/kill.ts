#!/usr/bin/env node
// cap-electron kill — terminates all Node/Electron processes tied to this project root

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const marker = `${path.sep}node_modules${path.sep}`;
const markerIdx = __dirname.indexOf(marker);
// Absolute, because it is matched against command lines: '.' would match everything.
const capacitorRoot = path.resolve(process.env['CAPACITOR_ROOT_DIR']
  ?? (markerIdx >= 0 ? __dirname.slice(0, markerIdx) : process.cwd()));
const electronDir = path.join(capacitorRoot, 'electron');

if (!fs.existsSync(electronDir)) {
  console.error('[cap-electron] electron/ not found — run: npx cap-electron add');
  process.exit(1);
}

// The parent is the cap-electron dispatcher, whose command line contains the root too.
const ownPids = [process.pid, process.ppid];

if (os.platform() === 'win32') {
  killWindows();
} else {
  killUnix();
}

// A Node/Electron process that mentions this project's path, or an executable from inside the
// project. An editor with a project file open, or a sibling folder whose name only starts the
// same (app, app-two), is not ours to kill.
function isProjectProcess(command: string): boolean {
  if (command.startsWith(`${capacitorRoot}/`)) return true;
  const escaped = capacitorRoot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return /^(?:.*?\/)?(?:node|bun|electron)\s/i.test(command)
    && new RegExp(`[\\s"'=]${escaped}(?:[/\\s"']|$)`).test(command);
}

function killUnix(): void {
  let raw = '';
  try {
    raw = execFileSync('ps', ['-axww', '-o', 'pid=,command='], { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 });
  } catch { /* handled below as no matches */ }

  const pids = raw
    .split('\n')
    .map((line) => /^\s*(\d+)\s+(.*)$/.exec(line))
    .filter((match) => match !== null && isProjectProcess(match[2]))
    .map((match) => Number(match[1]))
    .filter((pid) => !ownPids.includes(pid));

  if (pids.length === 0) {
    console.log('[cap-electron] No matching processes found.');
    return;
  }

  let killed = 0;
  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGTERM');
      console.log(`  ✓  killed pid ${pid}`);
      killed++;
    } catch {
      // already gone
    }
  }

  console.log(`[cap-electron] Sent SIGTERM to ${killed} process(es).`);
}

function killWindows(): void {
  let raw = '';
  try {
    // wmic is absent on many current Windows installs. PowerShell + CIM is the
    // supported replacement. The path goes in through the environment because
    // PowerShell parses arguments after -Command as more code.
    raw = execFileSync('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-ExecutionPolicy',
      'Bypass',
      '-Command',
      `
$Root = $env:CAP_ELECTRON_KILL_ROOT
$CurrentPid = $PID
$Inside = $Root + '\\'
$Mentions = '(^|[\\s\\x22\\x27=])' + [regex]::Escape($Root) + '([\\\\/\\s\\x22\\x27]|$)'
Get-CimInstance Win32_Process |
  Where-Object {
    $_.ProcessId -ne $CurrentPid -and
    (
      ($_.ExecutablePath -and $_.ExecutablePath.StartsWith($Inside, [System.StringComparison]::OrdinalIgnoreCase)) -or
      ($_.Name -match '^(node|bun|electron)\\.exe$' -and $_.CommandLine -match $Mentions)
    )
  } |
  ForEach-Object { $_.ProcessId }
`.trim(),
    ], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CAP_ELECTRON_KILL_ROOT: capacitorRoot },
    });
  } catch { /* ignore */ }

  const pids = raw
    .split('\n')
    .map((l) => parseInt(l.trim(), 10))
    .filter((pid) => pid > 0 && !ownPids.includes(pid) && !isNaN(pid));

  if (pids.length === 0) {
    console.log('[cap-electron] No matching processes found.');
    return;
  }

  let killed = 0;
  for (const pid of pids) {
    try {
      execFileSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
      console.log(`  ✓  killed pid ${pid}`);
      killed++;
    } catch { /* already gone */ }
  }

  console.log(`[cap-electron] Terminated ${killed} process(es).`);
}
