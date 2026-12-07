import type { PhotoDockApi } from '../shared-types';

declare global {
  interface Window {
    photodock: PhotoDockApi;
  }
}

export {};
