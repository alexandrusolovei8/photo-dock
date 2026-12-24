import { useState } from 'react';
import type { Album } from '../../shared-types';
import { count as countOf, errorText } from './format';

const NEW = 'new';

/** Adds photos to an existing album or to a new one. */
export function AlbumPicker({
  sha256s,
  albums,
  onDone,
  suggestedName = '',
}: {
  sha256s: string[];
  albums: Album[];
  onDone: (message: string) => void;
  suggestedName?: string;
}) {
  const [target, setTarget] = useState<string>(albums[0] ? String(albums[0].id) : NEW);
  const [name, setName] = useState(suggestedName);
  const [error, setError] = useState<string | null>(null);
  const count = sha256s.length;

  const add = async () => {
    setError(null);
    try {
      if (target === NEW) {
        await window.photodock.createAlbum(name, sha256s);
        onDone(`Created “${name.trim()}” with ${countOf(count, 'photo')}.`);
      } else {
        const album = albums.find((a) => String(a.id) === target);
        await window.photodock.addToAlbum(Number(target), sha256s);
        onDone(`Added ${countOf(count, 'photo')} to “${album?.name ?? 'album'}”.`);
      }
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <span className="album-picker">
      <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Album">
        {albums.map((album) => (
          <option key={album.id} value={album.id}>
            {album.name}
          </option>
        ))}
        <option value={NEW}>New album…</option>
      </select>
      {target === NEW && (
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Album name"
          aria-label="New album name"
          maxLength={80}
          onKeyDown={(e) => e.key === 'Enter' && void add()}
        />
      )}
      <button type="button" className="primary" disabled={count === 0 || (target === NEW && !name.trim())} onClick={() => void add()}>
        Add {count > 0 ? count : ''} to album
      </button>
      {error && <span className="danger-text small" role="alert">{error}</span>}
    </span>
  );
}
