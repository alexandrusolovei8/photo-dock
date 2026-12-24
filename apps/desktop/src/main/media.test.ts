import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ nativeImage: {}, net: {}, protocol: {} }));

const { parseMediaUrl, parseRange, streamFile } = await import('./media');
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

describe('parseRange', () => {
  it.each([
    [null, null],
    ['bytes=0-', { start: 0, end: 99 }],
    ['bytes=10-19', { start: 10, end: 19 }],
    ['bytes=90-500', { start: 90, end: 99 }],
    ['bytes=-10', { start: 90, end: 99 }],
    ['bytes=-500', { start: 0, end: 99 }],
    ['bytes=100-', 'unsatisfiable'],
    ['bytes=-0', 'unsatisfiable'],
    ['bytes=20-10', null],
    ['bytes=0-1,5-6', null],
    ['bytes=-', null],
    ['items=0-1', null],
  ])('%s', (header, expected) => {
    expect(parseRange(header, 100)).toEqual(expected);
  });
});

describe('streamFile', () => {
  let dir: string;
  let video: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'photodock-media-'));
    video = join(dir, 'clip.MOV');
    writeFileSync(video, '0123456789');
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('sends the whole file and announces that it can seek', async () => {
    const response = await streamFile(video, null);
    expect(response.status).toBe(200);
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect(response.headers.get('content-type')).toBe('video/mp4');
    expect(await response.text()).toBe('0123456789');
  });

  it('sends only the bytes the player asks for', async () => {
    const response = await streamFile(video, 'bytes=3-5');
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe('bytes 3-5/10');
    expect(response.headers.get('content-length')).toBe('3');
    expect(await response.text()).toBe('345');
  });

  it('refuses a range past the end', async () => {
    const response = await streamFile(video, 'bytes=10-');
    expect(response.status).toBe(416);
    expect(response.headers.get('content-range')).toBe('bytes */10');
  });
});
