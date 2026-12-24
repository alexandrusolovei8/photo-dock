type MediaKind = 'thumb' | 'original';
type MediaResolver = (kind: MediaKind, sha256: string) => string;

// In the desktop app the main process serves both, by hash, through its own scheme.
let resolve: MediaResolver = (kind, sha256) => `photodock://${kind}/${sha256}`;

/** The web demo has no main process: it draws its own pictures. */
export function setMediaResolver(resolver: MediaResolver): void {
  resolve = resolver;
}

export const thumbUrl = (sha256: string) => resolve('thumb', sha256);
export const originalUrl = (sha256: string) => resolve('original', sha256);
