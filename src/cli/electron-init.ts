// Injects the Capacitor Electron bootstrap script into a built web index.html file.
import * as fs from 'fs';
import * as path from 'path';
import { CAP_ELECTRON_INIT_JS } from './electron-init-content.js';

const SCRIPT_TAG = '<script src="/electron-init.js"></script>';
const BODY_OPEN_RE = /<body\b[^>]*>/i;

export function injectScriptAfterBodyOpen(html: string): string | null {
  if (!BODY_OPEN_RE.test(html)) return null;
  return html.replace(BODY_OPEN_RE, (bodyTag) => `${bodyTag}\n    ${SCRIPT_TAG}`);
}

export function ensurePublicInit(capacitorRoot: string): void {
  const dest = path.join(capacitorRoot, 'public', 'electron-init.js');
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, CAP_ELECTRON_INIT_JS, 'utf-8');
  } catch (e) {
    console.error(`[cap-electron] Failed to write public/electron-init.js: ${e instanceof Error ? e.message : String(e)}`);
  }
}

// The page the web build starts from: Vite, Angular, Create React App.
const SOURCE_PAGES = ['index.html', 'src/index.html', 'public/index.html'];

export function ensureRootScriptTag(capacitorRoot: string): void {
  const page = SOURCE_PAGES.find((file) => fs.existsSync(path.join(capacitorRoot, file)));
  if (!page) return;
  const htmlPath = path.join(capacitorRoot, page);
  try {
    const html = fs.readFileSync(htmlPath, 'utf-8');
    if (html.includes('electron-init.js')) return;
    const patched = injectScriptAfterBodyOpen(html);
    if (!patched) return;
    fs.writeFileSync(htmlPath, patched, 'utf-8');
    console.log(`[cap-electron] Injected electron-init.js into ${page}`);
  } catch (e) {
    console.error(`[cap-electron] Failed to patch ${page}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Returns what is wrong when the built page doesn't load electron-init.js. Without the script the
 * app still starts, but Preferences, Filesystem and the other plugins silently use their web versions.
 */
export function findInitScriptProblem(webDir: string, fileMode: boolean): string | null {
  const html = fs.readFileSync(path.join(webDir, 'index.html'), 'utf-8');
  const src = /<script\b[^>]*\bsrc=["']([^"']*electron-init[^"']*)["']/i.exec(html)?.[1];
  if (!src) return 'index.html in the web build does not load electron-init.js';
  if (fileMode && src.startsWith('/')) return `index.html in the web build loads "${src}", which does not work with loadMode "file"`;
  if (!fs.existsSync(path.join(webDir, src.replace(/[?#].*$/, '')))) return `the web build does not contain ${src}`;
  return null;
}

export function ensureAppInit(appDir: string): void {
  const dest = path.join(appDir, 'electron-init.js');
  try {
    fs.writeFileSync(dest, CAP_ELECTRON_INIT_JS, 'utf-8');
  } catch (e) {
    console.error(`[cap-electron] Failed to write electron/app/electron-init.js: ${e instanceof Error ? e.message : String(e)}`);
  }

  const htmlPath = path.join(appDir, 'index.html');
  if (!fs.existsSync(htmlPath)) return;
  try {
    let html = fs.readFileSync(htmlPath, 'utf-8');
    // Strip any electron-init script Vite may have kept, hashed, or moved from the
    // root index.html (via ensureRootScriptTag). Re-inject from scratch so position
    // and filename are authoritative for the production app.
    html = html.replace(/<script\b[^>]*\bsrc=["'][^"']*electron-init[^"']*["'][^>]*>\s*<\/script>/gi, '');
    const patched = injectScriptAfterBodyOpen(html);
    if (!patched) return;
    fs.writeFileSync(htmlPath, patched, 'utf-8');
    console.log('[cap-electron] Injected electron-init.js into electron/app/index.html');
  } catch (e) {
    console.error(`[cap-electron] Failed to patch electron/app/index.html: ${e instanceof Error ? e.message : String(e)}`);
  }
}
