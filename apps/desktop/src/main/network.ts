import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';

/** Is this a private (home/office) IP? 10.x, 172.16-31.x, 192.168.x */
export function isPrivateIPv4(address: string): boolean {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = parts as [number, number, number, number];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/**
 * Is this address on the same local network (or this computer)? Accepts private IPv4,
 * loopback, IPv4-mapped IPv6, and IPv6 unique-local (fc00::/7) and link-local (fe80::/10).
 */
export function isLocalAddress(address: string): boolean {
  const ip = address.toLowerCase().replace(/^::ffff:/, '');
  if (ip.includes('.')) return ip.startsWith('127.') || isPrivateIPv4(ip);
  return ip === '::1' || /^f[cd][0-9a-f]{2}:/.test(ip) || /^fe[89ab][0-9a-f]:/.test(ip);
}

/** Typical names of virtual adapters the phone cannot reach. */
const VIRTUAL_ADAPTER = /(vEthernet|VirtualBox|VMware|docker|br-|veth|utun|WSL|Hyper-V|tailscale|zerotier)/i;

/**
 * Returns this computer's private IPv4 addresses, most likely real
 * Wi-Fi/Ethernet first. The first one goes into the QR code.
 */
export function listLanAddresses(
  interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces(),
): string[] {
  const candidates: { address: string; score: number }[] = [];
  for (const [name, infos] of Object.entries(interfaces)) {
    for (const info of infos ?? []) {
      if (info.family !== 'IPv4' || info.internal || !isPrivateIPv4(info.address)) continue;
      let score = 0;
      if (VIRTUAL_ADAPTER.test(name)) score -= 10;
      if (/wi-?fi|wlan|wlp|en0|ethernet|eth0|enp/i.test(name)) score += 5;
      if (info.address.startsWith('192.168.')) score += 2;
      candidates.push({ address: info.address, score });
    }
  }
  candidates.sort((x, y) => y.score - x.score);
  return [...new Set(candidates.map((c) => c.address))];
}
