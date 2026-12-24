import { join } from 'node:path';

export interface DataPaths {
  /** Where photos are stored, as plain folders. */
  libraryRoot: string;
  /** The app's own data: index and thumbnails. */
  userData: string;
  /** Where versions before 0.1.0 kept their data. */
  legacyUserData: string;
}

/**
 * Photos go to the user's Pictures folder; the index lives with the app's own data. Neither is
 * inside the project folder, so nothing personal can end up in Git.
 *
 * `sandbox` puts everything under one folder instead. The end-to-end tests need it: Windows reads
 * the location of AppData and Pictures from the user's profile, not from environment variables,
 * so changing `HOME` or `APPDATA` would not keep a test away from the real library.
 */
export function dataPaths(system: { appData: string; pictures: string }, sandbox?: string): DataPaths {
  const appData = sandbox ? join(sandbox, 'AppData') : system.appData;
  const pictures = sandbox ? join(sandbox, 'Pictures') : system.pictures;
  return {
    libraryRoot: join(pictures, 'PhotoDock'),
    // The same data folder in development and in the installed app.
    userData: join(appData, 'PhotoDock'),
    legacyUserData: join(appData, '@photodock', 'desktop'),
  };
}
