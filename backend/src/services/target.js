import { Resolver } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { HttpError } from '../middleware/errors.js';

const blocked = new BlockList();
for (const [network, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(network, bits, 'ipv4');
for (const [network, bits] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
]) blocked.addSubnet(network, bits, 'ipv6');

const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');

export function isPublicAddress(address) {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  return family === 6 && !address.includes('%') &&
    globalV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6');
}

async function resolveAddresses(hostname, signal) {
  const resolver = new Resolver();
  const abort = () => resolver.cancel();
  signal.addEventListener('abort', abort, { once: true });
  try {
    const query = async (family) => {
      try {
        return await (family === 4 ? resolver.resolve4(hostname) : resolver.resolve6(hostname));
      } catch (error) {
        if (error.code === 'ENODATA' || error.code === 'ENOTFOUND') return [];
        throw error;
      }
    };
    return (await Promise.all([query(4), query(6)])).flat();
  } finally {
    signal.removeEventListener('abort', abort);
    resolver.cancel();
  }
}

export function parseTarget(value) {
  let url;
  try { url = new URL(value); } catch { throw new HttpError(400, 'Enter a valid HTTP or HTTPS URL.'); }
  const authority = /^(?:https?):\/\/([^/?#]*)/i.exec(value)?.[1];
  if (!authority || authority.includes('@') || authority.includes('\\') ||
      url.username || url.password || value.includes('#')) {
    throw new HttpError(400, 'Use an HTTP or HTTPS URL without credentials or fragments.');
  }
  return url;
}

export async function validateTarget(value, {
  demoTargetUrl = null,
  signal = AbortSignal.timeout(5000),
  lookup = resolveAddresses,
} = {}) {
  signal.throwIfAborted();
  const url = parseTarget(value);
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (demoTargetUrl && value === demoTargetUrl && (hostname === '127.0.0.1' || hostname === '::1')) {
    return { url, hostname, address: hostname, family: isIP(hostname) };
  }
  if (/(^|\.)localhost\.?$/i.test(hostname) || (!isIP(hostname) && !hostname.includes('.'))) {
    throw new HttpError(400, 'Target must use a public address.');
  }
  const addresses = isIP(hostname) ? [hostname] : await lookup(hostname, signal);
  signal.throwIfAborted();
  if (!addresses.length || addresses.some((address) => !isPublicAddress(address))) {
    throw new HttpError(400, 'Target must use a public address.');
  }
  return { url, hostname, address: addresses[0], family: isIP(addresses[0]) };
}
