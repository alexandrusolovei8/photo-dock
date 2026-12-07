import { describe, expect, it } from 'vitest';
import { parseHelloRequest } from './protocol';

describe('parseHelloRequest', () => {
  it('accepts a valid hello and trims the name', () => {
    expect(parseHelloRequest({ protocol: 1, deviceName: '  Pixel 8 ', platform: 'android' })).toEqual({
      ok: true,
      value: { protocol: 1, deviceName: 'Pixel 8', platform: 'android' },
    });
  });

  it.each([
    ['null', null],
    ['a string', 'hello'],
    ['no protocol', { deviceName: 'x', platform: 'ios' }],
    ['empty name', { protocol: 1, deviceName: ' ', platform: 'ios' }],
    ['unknown platform', { protocol: 1, deviceName: 'x', platform: 'symbian' }],
  ])('rejects %s', (_label, body) => {
    expect(parseHelloRequest(body).ok).toBe(false);
  });
});
