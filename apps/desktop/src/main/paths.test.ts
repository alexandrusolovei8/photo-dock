import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dataPaths } from './paths';

const system = { appData: join('/real', 'AppData'), pictures: join('/real', 'Pictures') };

describe('dataPaths', () => {
  it('uses the system folders normally', () => {
    expect(dataPaths(system)).toEqual({
      libraryRoot: join('/real', 'Pictures', 'PhotoDock'),
      userData: join('/real', 'AppData', 'PhotoDock'),
      legacyUserData: join('/real', 'AppData', '@photodock', 'desktop'),
    });
  });

  it('never points at a system folder when sandboxed', () => {
    const sandbox = join('/tmp', 'e2e');
    for (const path of Object.values(dataPaths(system, sandbox))) expect(path.startsWith(sandbox)).toBe(true);
  });
});
