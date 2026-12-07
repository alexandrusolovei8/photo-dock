import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { moveLegacyData } from './legacy';

describe('moveLegacyData', () => {
  it('moves the old data folder to the new one', () => {
    const root = mkdtempSync(join(tmpdir(), 'pd-legacy-'));
    mkdirSync(join(root, '@photodock', 'desktop'), { recursive: true });
    writeFileSync(join(root, '@photodock', 'desktop', 'library.db'), 'index');
    expect(moveLegacyData(join(root, '@photodock', 'desktop'), join(root, 'PhotoDock'))).toBe(true);
    expect(readFileSync(join(root, 'PhotoDock', 'library.db'), 'utf8')).toBe('index');
  });

  it('never overwrites an existing data folder', () => {
    const root = mkdtempSync(join(tmpdir(), 'pd-legacy-'));
    mkdirSync(join(root, '@photodock', 'desktop'), { recursive: true });
    mkdirSync(join(root, 'PhotoDock'));
    writeFileSync(join(root, 'PhotoDock', 'library.db'), 'new');
    expect(moveLegacyData(join(root, '@photodock', 'desktop'), join(root, 'PhotoDock'))).toBe(false);
    expect(readFileSync(join(root, 'PhotoDock', 'library.db'), 'utf8')).toBe('new');
  });

  it('does nothing on a fresh install', () => {
    const root = mkdtempSync(join(tmpdir(), 'pd-legacy-'));
    expect(moveLegacyData(join(root, 'missing'), join(root, 'PhotoDock'))).toBe(false);
  });
});
