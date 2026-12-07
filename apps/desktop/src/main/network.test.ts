import { describe, expect, it } from 'vitest';
import type { NetworkInterfaceInfo } from 'node:os';
import { isLocalAddress, isPrivateIPv4, listLanAddresses } from './network';

const v4 = (address: string, internal = false): NetworkInterfaceInfo => ({
  address,
  netmask: '255.255.255.0',
  family: 'IPv4',
  mac: '00:00:00:00:00:00',
  internal,
  cidr: `${address}/24`,
});

describe('isPrivateIPv4', () => {
  it.each(['10.0.0.5', '172.16.0.1', '172.31.255.255', '192.168.1.20'])('%s is private', (ip) => {
    expect(isPrivateIPv4(ip)).toBe(true);
  });
  it.each(['8.8.8.8', '172.32.0.1', '127.0.0.1', '169.254.1.1', 'nope'])('%s is not private', (ip) => {
    expect(isPrivateIPv4(ip)).toBe(false);
  });
});

describe('listLanAddresses', () => {
  it('prefers the real Wi-Fi over virtual adapters and drops loopback', () => {
    const result = listLanAddresses({
      'vEthernet (WSL)': [v4('172.20.0.1')],
      Loopback: [v4('127.0.0.1', true)],
      'Wi-Fi': [v4('192.168.1.20')],
      Ethernet: [v4('10.0.0.8')],
    });
    expect(result[0]).toBe('192.168.1.20');
    expect(result.at(-1)).toBe('172.20.0.1');
    expect(result).not.toContain('127.0.0.1');
  });

  it('returns an empty list without a local network', () => {
    expect(listLanAddresses({ lo: [v4('127.0.0.1', true)] })).toEqual([]);
  });
});

describe('isLocalAddress', () => {
  it.each(['127.0.0.1', '192.168.1.20', '::ffff:10.0.0.5', '::1', 'fd12:3456::1', 'fe80::1c2b:3cff:fe4d:1'])(
    '%s is local',
    (ip) => expect(isLocalAddress(ip)).toBe(true),
  );
  it.each(['8.8.8.8', '::ffff:8.8.8.8', '2001:4860:4860::8888', '172.32.0.1', ''])('%s is not local', (ip) => {
    expect(isLocalAddress(ip)).toBe(false);
  });
});
