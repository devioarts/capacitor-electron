import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { adoptLegacySecureStorage, resolveAppVersion, resolveUserDataName, resolveUserDataPath } from '../../src/adapter/main/app-identity.js';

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

describe('adoptLegacySecureStorage', () => {
  let userData: string;
  let legacy: string;
  let target: string;
  beforeEach(() => {
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'cap-electron-user-data-'));
    legacy = path.join(userData, 'CapacitorStorage', 'secure-storage.json');
    target = path.join(userData, 'secure-storage.json');
    fs.mkdirSync(path.dirname(legacy));
  });
  afterEach(() => { fs.rmSync(userData, { recursive: true, force: true }); });

  it('copies the 0.3 file once and keeps the original', () => {
    fs.writeFileSync(legacy, '{"a":"old"}');
    adoptLegacySecureStorage(userData);
    expect(fs.readFileSync(target, 'utf-8')).toBe('{"a":"old"}');
    expect(fs.readFileSync(legacy, 'utf-8')).toBe('{"a":"old"}');
    expect(fs.readdirSync(userData).sort()).toEqual(['CapacitorStorage', 'secure-storage.json']);

    fs.writeFileSync(target, '{}');
    adoptLegacySecureStorage(userData);
    expect(fs.readFileSync(target, 'utf-8')).toBe('{}');
  });

  it('does nothing without 0.3 data', () => {
    adoptLegacySecureStorage(userData);
    expect(fs.existsSync(target)).toBe(false);
  });
});
