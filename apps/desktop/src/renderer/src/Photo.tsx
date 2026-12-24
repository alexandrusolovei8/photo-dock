import { useState } from 'react';
import { PhotosIcon } from './icons';
import { originalUrl, thumbUrl } from './media';

/**
 * A picture that tries each source once. When one fails it moves on to the next, and after the last
 * one it shows a placeholder: it never goes back to a source that failed, which would reload forever.
 */
function Fallback({ sources, alt, className }: { sources: string[]; alt: string; className?: string }) {
  const [failed, setFailed] = useState(0);
  const src = sources[failed];
  if (!src) {
    return (
      <span className={`photo-missing ${className ?? ''}`} role={alt ? 'img' : undefined} aria-label={alt || undefined}>
        <PhotosIcon />
      </span>
    );
  }
  return (
    <img
      key={src}
      src={src}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(failed + 1)}
    />
  );
}

export function Thumb({ sha256, alt }: { sha256: string; alt: string }) {
  return <Fallback key={sha256} sources={[thumbUrl(sha256)]} alt={alt} />;
}

/** The original, or its thumbnail for formats the app cannot decode (HEIC). */
export function Original({ sha256, alt }: { sha256: string; alt: string }) {
  return <Fallback key={sha256} sources={[originalUrl(sha256), thumbUrl(sha256)]} alt={alt} />;
}
