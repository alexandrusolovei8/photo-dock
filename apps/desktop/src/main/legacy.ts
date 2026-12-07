import { existsSync, mkdirSync, renameSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Versions before 0.1.0 kept their data under the package name (`@photodock/desktop`).
 * Move it once to the new folder so the library index is not lost. Never overwrites.
 */
export function moveLegacyData(legacyDir: string, userData: string): boolean {
  if (!existsSync(legacyDir) || existsSync(userData)) return false;
  mkdirSync(dirname(userData), { recursive: true });
  renameSync(legacyDir, userData);
  return true;
}
