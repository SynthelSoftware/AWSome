import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';

const awsDomains = [
  'amazonaws.com',
  'amazonaws.com.cn',
  'amazonaws.eu',
  'amazonaws-us-gov.com',
  'api.aws',
  'on.aws',
  'aws.dev',
  'awsapps.com',
  'amazon.com',
  'amazon.com.cn',
  'amazonaws.cn',
  'cloudfront.net',
  'c2s.ic.gov',
  'sc2s.sgov.gov',
];

const loopback = new net.BlockList();
loopback.addSubnet('127.0.0.0', 8, 'ipv4');
loopback.addAddress('::1', 'ipv6');

// Deliberately leaves out link-local: 169.254.169.254 is the cloud metadata service.
const privateNetworks = new net.BlockList();
privateNetworks.addSubnet('10.0.0.0', 8, 'ipv4');
privateNetworks.addSubnet('172.16.0.0', 12, 'ipv4');
privateNetworks.addSubnet('192.168.0.0', 16, 'ipv4');
privateNetworks.addSubnet('fc00::', 7, 'ipv6');
// Inside the private range, but AWS serves machine credentials there.
const metadata = new net.BlockList();
metadata.addSubnet('fd00:ec2::', 32, 'ipv6');

export class EndpointError extends Error {
  readonly code = 'EndpointNotAllowed';
}

export interface TrustedEndpoint {
  url: URL;
  /** Connects only to addresses the policy permits, checked on every new connection. */
  agent: http.Agent;
}

function normalizeHost(host: string): string {
  return host
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
}

function isLoopbackHost(host: string): boolean {
  return host === 'localhost' || (net.isIP(host) !== 0 && matches(loopback, host));
}

function matches(list: net.BlockList, address: string): boolean {
  return list.check(address, net.isIPv6(address) ? 'ipv6' : 'ipv4');
}

function isAwsHost(host: string): boolean {
  return awsDomains.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

/**
 * Loopback is trusted by default. Any other host must be named with --allow-endpoint, and even
 * then may only resolve to a private or loopback address, so an alias for AWS is still refused.
 */
export function trustEndpoint(
  value: string,
  allowedHosts: readonly string[] = [],
): TrustedEndpoint {
  const url = URL.parse(value);
  if (!url || !['http:', 'https:'].includes(url.protocol)) {
    throw new EndpointError('The emulator endpoint must be an http:// or https:// URL.');
  }
  if (url.username || url.password) {
    throw new EndpointError('The emulator endpoint must not contain a username or password.');
  }
  if (url.pathname !== '/' || url.search || url.hash) {
    throw new EndpointError('The emulator endpoint must be only a scheme, host and port.');
  }

  const host = normalizeHost(url.hostname);
  if (isAwsHost(host)) {
    throw new EndpointError(`${host} is an AWS domain. Only local emulators are allowed.`);
  }
  const local = isLoopbackHost(host);
  if (!local && !allowedHosts.map(normalizeHost).includes(host)) {
    throw new EndpointError(
      `${host} is not a loopback address. If you trust it, add --allow-endpoint ${host}.`,
    );
  }

  const permitted = (address: string) =>
    matches(loopback, address) ||
    (!local && matches(privateNetworks, address) && !matches(metadata, address));
  // Node skips DNS lookup for IP literals, so they are checked here instead.
  if (net.isIP(host) && !permitted(host)) {
    throw new EndpointError(`${host} is not a private or loopback address.`);
  }

  const options: http.AgentOptions = { keepAlive: true, lookup: guardedLookup(permitted) };
  const agent = url.protocol === 'https:' ? new https.Agent(options) : new http.Agent(options);
  // The lookup is skipped for IP addresses, so a request to another one is stopped here.
  const connect = agent.createConnection.bind(agent);
  agent.createConnection = (target, callback) => {
    if (!target.host || !net.isIP(target.host) || permitted(target.host)) {
      return connect(target, callback);
    }
    const error = new EndpointError(`${target.host} is not an allowed address.`);
    // The callback's type asks for a connection even when there is none.
    callback?.(error, undefined as never);
    return undefined;
  };
  return { url, agent };
}

export function guardedLookup(permitted: (address: string) => boolean): net.LookupFunction {
  return (hostname, options, callback) => {
    dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
      if (error) return callback(error, '', 0);
      const first = addresses[0];
      if (!first || !addresses.every(({ address }) => permitted(address))) {
        return callback(
          new EndpointError(`${hostname} resolved to an address that is not allowed.`),
          '',
          0,
        );
      }
      if (options.all) callback(null, addresses);
      else callback(null, first.address, first.family);
    });
  };
}
