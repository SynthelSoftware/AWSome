import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, expect, test, vi } from 'vitest';
import dns from 'node:dns';
import { trustEndpoint } from '../../apps/server/src/endpoint.ts';

afterEach(() => vi.restoreAllMocks());

test.each([
  'http://localhost:4566',
  'http://LOCALHOST.:4566',
  'http://127.0.0.1:4566',
  'http://127.8.8.8',
  'https://[::1]:4566',
])('allows loopback %s', (url) => {
  expect(() => trustEndpoint(url)).not.toThrow();
});

test.each([
  ['https://s3.amazonaws.com', 'AWS domain'],
  ['https://S3.AmazonAWS.com.', 'AWS domain'],
  ['https://s3.cn-north-1.amazonaws.com.cn', 'AWS domain'],
  ['https://abc.lambda-url.us-east-1.on.aws', 'AWS domain'],
  ['http://floci:4566', '--allow-endpoint floci'],
  ['http://192.168.1.5:4566', 'not a loopback'],
  ['http://169.254.169.254', 'not a loopback'],
  ['http://0.0.0.0:4566', 'not a loopback'],
  ['http://2852039166', 'not a loopback'],
  ['http://localhost.evil.test', 'not a loopback'],
  ['http://user:pw@localhost', 'username or password'],
  ['http://localhost/path', 'only a scheme'],
  ['file:///etc/passwd', 'http:// or https://'],
  ['nonsense', 'http:// or https://'],
])('rejects %s', (url, reason) => {
  expect(() => trustEndpoint(url)).toThrow(reason);
});

test('--allow-endpoint trusts private hosts but never AWS, public or metadata addresses', () => {
  expect(() => trustEndpoint('http://floci:4566', ['floci'])).not.toThrow();
  expect(() => trustEndpoint('http://192.168.1.5', ['192.168.1.5'])).not.toThrow();
  expect(() => trustEndpoint('http://[fd00::1]', ['fd00::1'])).not.toThrow();
  for (const host of [
    '169.254.169.254',
    '[fd00:ec2::254]',
    '8.8.8.8',
    's3.amazonaws.com',
    '0.0.0.0',
  ]) {
    expect(() => trustEndpoint(`http://${host}`, [host])).toThrow();
  }
});

async function requestVia(url: string, allowed: string[], addresses: string[]) {
  vi.spyOn(dns, 'lookup').mockImplementation(((
    _host: string,
    _options: object,
    callback: (error: null, found: dns.LookupAddress[]) => void,
  ) =>
    callback(
      null,
      addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })),
    )) as never);
  const { agent } = trustEndpoint(url, allowed);
  return new Promise<number | undefined>((resolve, reject) => {
    http
      .get(url, { agent, timeout: 2000 }, (response) => {
        response.resume();
        resolve(response.statusCode);
      })
      .on('error', reject);
  });
}

test('checks the resolved address when it connects', async () => {
  const server = http.createServer((_request, response) => response.end('ok'));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await expect(requestVia(`http://floci:${port}`, ['floci'], ['127.0.0.1'])).resolves.toBe(200);
    vi.restoreAllMocks();
    for (const addresses of [['52.216.0.1'], ['169.254.169.254'], ['127.0.0.1', '8.8.8.8']]) {
      await expect(requestVia(`http://floci:${port}`, ['floci'], addresses)).rejects.toThrow(
        'not allowed',
      );
      vi.restoreAllMocks();
    }
    await expect(requestVia(`http://localhost:${port}`, [], ['10.0.0.1'])).rejects.toThrow(
      'not allowed',
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test('the agent refuses other IP addresses, which skip the name lookup', async () => {
  const { agent } = trustEndpoint('http://localhost:4566');
  const failure = await new Promise((resolve) => {
    http.get('http://169.254.169.254/', { agent }, resolve).on('error', resolve);
  });
  expect(failure).toMatchObject({ code: 'EndpointNotAllowed' });
});
