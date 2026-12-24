import { mkdirSync } from 'node:fs';
import { app } from 'electron';
import { startApp } from './app';
import { moveLegacyData } from './legacy';
import { dataPaths } from './paths';

const paths = dataPaths(
  { appData: app.getPath('appData'), pictures: app.getPath('pictures') },
  // Only for tests: an installed app always uses the user's folders.
  app.isPackaged ? undefined : process.env['PHOTODOCK_SANDBOX'],
);
app.setPath('userData', paths.userData);
moveLegacyData(paths.legacyUserData, paths.userData);
mkdirSync(paths.userData, { recursive: true });

// Two copies of the app would index the same database and offer two different QR codes.
// The lock belongs to the data folder, so it must be asked for after choosing it.
if (app.requestSingleInstanceLock()) startApp(paths);
else app.quit();
