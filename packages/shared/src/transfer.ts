/**
 * Transfer protocol: how photos travel from the phone to the computer and how
 * the phone learns that it is safe to delete them.
 *
 * 1. `POST /api/v1/assets/check`  → which files does the computer already have, and which ones did
 *    the user throw away there?
 * 2. `PUT  /api/v1/assets/:sha256` → stream one file; the computer hashes it while
 *    writing and rejects it if the hash does not match the URL.
 * 3. `POST /api/v1/assets/verify` → right before deleting, the computer re-reads each
 *    stored file from disk and confirms its hash. Only confirmed files may be deleted.
 */

/** Headers sent with every upload. */
export const UPLOAD_HEADERS = {
  /** Original file name on the phone, URI-encoded. */
  fileName: 'x-photodock-file-name',
  /** Capture time in milliseconds since epoch, as reported by the phone gallery. */
  createdAt: 'x-photodock-created-at',
  /** Identifier of the asset in the phone gallery. */
  assetId: 'x-photodock-asset-id',
} as const;

/** Most files a single check or verify request may list. */
export const MAX_BATCH = 500;

const SHA256 = /^[a-f0-9]{64}$/;

export function isSha256(value: unknown): value is string {
  return typeof value === 'string' && SHA256.test(value);
}

export interface CheckRequest {
  sha256s: string[];
}

export interface CheckResponse {
  ok: true;
  /** Hashes the computer already stores. The phone can skip uploading them. */
  stored: string[];
  /**
   * Hashes the user moved to the trash on the computer. The phone must not send them again, and
   * must not count them as safe on the computer either. Older desktop versions do not send this.
   */
  trashed?: string[];
}

export interface UploadResponse {
  ok: true;
  sha256: string;
  /** `stored` = new file saved; `duplicate` = an identical file was already in the library. */
  status: 'stored' | 'duplicate';
  /** Path inside the library, for display (for example `2024/07/IMG_0001.jpg`). */
  relativePath: string;
}

export interface VerifyRequest {
  sha256s: string[];
}

export interface VerifyResponse {
  ok: true;
  /** Files re-read from disk whose hash matches: safe to delete from the phone. */
  verified: string[];
  /** Files the computer does not have, or whose copy is damaged. Never delete these. */
  missing: string[];
}

/** Validates a body containing a list of hashes. */
export function parseHashList(
  body: unknown,
): { ok: true; value: string[] } | { ok: false; message: string } {
  if (typeof body !== 'object' || body === null) {
    return { ok: false, message: 'The body must be a JSON object.' };
  }
  const { sha256s } = body as Record<string, unknown>;
  if (!Array.isArray(sha256s)) return { ok: false, message: '"sha256s" must be an array.' };
  if (sha256s.length > MAX_BATCH) return { ok: false, message: `At most ${MAX_BATCH} hashes per request.` };
  if (!sha256s.every(isSha256)) {
    return { ok: false, message: 'Every hash must be 64 lowercase hexadecimal characters.' };
  }
  return { ok: true, value: [...new Set(sha256s)] };
}

/**
 * Makes a phone file name safe to use on Windows, macOS and Linux.
 * Keeps the extension, drops path separators and reserved characters.
 */
export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  let clean = base
    .replace(/[\u0000-\u001f<>:"|?*]/g, '_')
    .replace(/^[.\s]+/, '')
    .replace(/[.\s]+$/, '')
    .slice(0, 150);
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(clean)) clean = `_${clean}`;
  return clean || 'photo';
}
