import { describe, expect, it } from 'vitest';
import * as path from 'path';
import { resolveAppVersion, resolveUserDataName, resolveUserDataPath } from '../../src/adapter/main/app-identity.js';

describe('app identity helpers', () => {
  it('normalizes an app name into a safe userData directory name', () => {
    expect(resolveUserDataName('Tofík')).toBe('tofik');
    expect(resolveUserDataName('@Example/Tofík App')).toBe('example-tofik-app');
  });

  it('resolves a userData path from appData and appName', () => {
    expect(resolveUserDataPath('/Users/dev/AppData/Roaming', 'tofik'))
      .toBe(path.join('/Users/dev/AppData/Roaming', 'tofik'));
  });

  it('returns null when appName is missing', () => {
    expect(resolveUserDataName(undefined)).toBeNull();
    expect(resolveUserDataPath('/Users/dev/AppData/Roaming', undefined)).toBeNull();
  });

  it('ignores unreplaced template placeholders', () => {
    expect(resolveUserDataName('__APP_NAME__')).toBeNull();
    expect(resolveAppVersion({ version: '__APP_VERSION__' })).toBeNull();
  });

  it('resolves app version from package metadata', () => {
    expect(resolveAppVersion({ version: '1.2.3' })).toBe('1.2.3');
  });
});
