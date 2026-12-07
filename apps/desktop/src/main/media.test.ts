import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ nativeImage: {}, net: {}, protocol: {} }));

const { parseMediaUrl } = await import('./media');
const sha = 'a'.repeat(64);

describe('parseMediaUrl', () => {
  it('reads thumbnail and original URLs', () => {
    expect(parseMediaUrl(`photodock://thumb/${sha}`)).toEqual({ kind: 'thumb', sha256: sha });
    expect(parseMediaUrl(`photodock://original/${sha}/`)).toEqual({ kind: 'original', sha256: sha });
  });

  it.each([
    `photodock://thumb/${sha}/../../etc/passwd`,
    `photodock://thumb/C:/Windows/win.ini`,
    `photodock://other/${sha}`,
    `file:///${sha}`,
    `photodock://thumb/${'A'.repeat(64)}`,
  ])('refuses %s', (url) => {
    expect(parseMediaUrl(url)).toBeUndefined();
  });
});
