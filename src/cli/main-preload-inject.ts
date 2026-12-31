// Sources electron/main.ts and electron/preload.ts unmodified from the
// installed @devioarts/electron package, then injects the Capacitor-specific
// lines at the `// @devioarts/capacitor-electron:*` marker comments that
// package's own template ships (see its templates/electron/{main,preload}.ts).
// This keeps both files in sync with upstream automatically — only the
// injected lines are ours, not the surrounding file.
import * as fs from 'fs';
import * as path from 'path';

const MAIN_INJECTIONS: Record<string, string> = {
  '// @devioarts/capacitor-electron:imports': [
    'import {',
    '  bootstrapAppIdentity,',
    '  createCapacitorProtocolFileResolver,',
    '  resolveCapacitorFileAccess,',
    '  setCapacitorRuntimeConfig,',
    "} from '@devioarts/capacitor-electron/main';",
    '// Capacitor plugin bridge — registers the 16 built-in @capacitor/* shims.',
    "import './capacitor-plugins/generated/main.ts';",
    "import './capacitor-plugins/user/main.ts';",
  ].join('\n'),
  '// @devioarts/capacitor-electron:before-create': [
    'setCapacitorRuntimeConfig(config);',
    'bootstrapAppIdentity(config);',
  ].join('\n'),
  '// @devioarts/capacitor-electron:options': [
    '  resolveAppProtocolFile: createCapacitorProtocolFileResolver(',
    '    resolveCapacitorFileAccess(config.app?.protocol?.capacitorFileAccess),',
    '  ),',
  ].join('\n'),
};

const PRELOAD_INJECTIONS: Record<string, string> = {
  '// @devioarts/capacitor-electron:imports': [
    "import { createCapacitorPreloadBridge } from '@devioarts/capacitor-electron/preload';",
    "import { pluginsAuto as capacitorPluginsAuto } from './capacitor-plugins/generated/preload.ts';",
    "import { pluginsUser as capacitorPluginsUser } from './capacitor-plugins/user/preload.ts';",
  ].join('\n'),
  '// @devioarts/capacitor-electron:after-bridge': [
    'createCapacitorPreloadBridge({',
    '  plugins: { ...capacitorPluginsAuto, ...capacitorPluginsUser },',
    '});',
  ].join('\n'),
};

function inject(source: string, injections: Record<string, string>, fileLabel: string): string {
  let result = source;
  for (const [marker, code] of Object.entries(injections)) {
    if (!result.includes(marker)) {
      throw new Error(`${fileLabel}: expected marker "${marker}" not found — @devioarts/electron's template may have changed. Run: npx cap-electron upgrade --all once this package supports the new shape.`);
    }
    result = result.replace(marker, `${marker}\n${code}`);
  }
  return result;
}

// The template calls these files "owned by your app", so a replaced version is kept next to the new one.
function replaceFile(file: string, content: string): void {
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf-8') !== content) {
    const backup = `${file}.${Date.now()}.bak`;
    fs.copyFileSync(file, backup);
    console.log(`  backup   ${path.basename(backup)} (move your changes to electron/user/, then delete it)`);
  }
  fs.writeFileSync(file, content);
}

/**
 * Copies main.ts/preload.ts from @devioarts/electron's own installed
 * templates/electron/ into electronDir, with Capacitor's marker-based
 * injections applied. Throws if either source file is missing its expected
 * markers (an upstream template change this package hasn't caught up with yet).
 */
export function sourceAndInjectMainPreload(pkgTemplatesElectronDir: string, electronDir: string): void {
  const mainSrc = fs.readFileSync(path.join(pkgTemplatesElectronDir, 'main.ts'), 'utf-8');
  const preloadSrc = fs.readFileSync(path.join(pkgTemplatesElectronDir, 'preload.ts'), 'utf-8');

  const main = inject(mainSrc, MAIN_INJECTIONS, 'main.ts');
  const preload = inject(preloadSrc, PRELOAD_INJECTIONS, 'preload.ts');
  replaceFile(path.join(electronDir, 'main.ts'), main);
  replaceFile(path.join(electronDir, 'preload.ts'), preload);
}
