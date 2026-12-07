/** Validation for values that arrive from the UI over IPC. The UI is trusted less than the main process. */
import type { ReviewPatch } from './library/database';

export function isHashList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((s) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s));
}

/** Accepts `{ decision?: 'keep' | 'discard' | null, favorite?: boolean }` and nothing else. */
export function parseReviewPatch(value: unknown): ReviewPatch | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some((key) => key !== 'decision' && key !== 'favorite')) return null;
  const patch: ReviewPatch = {};
  if ('decision' in input) {
    if (input['decision'] !== null && input['decision'] !== 'keep' && input['decision'] !== 'discard') return null;
    patch.decision = input['decision'];
  }
  if ('favorite' in input) {
    if (typeof input['favorite'] !== 'boolean') return null;
    patch.favorite = input['favorite'];
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

export function isAlbumId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
