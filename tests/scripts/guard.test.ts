import { once } from 'node:events';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createGuard } from '../../scripts/guard.ts';

const servers: http.Server[] = [];
let seen: { url?: string | undefined; headers: string[]; body: string }[] = [];
let port: number;

const listen = async (server: http.Server) => {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return (server.address() as AddressInfo).port;
};

beforeEach(async () => {
  seen = [];
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const emulator = http.createServer((request, response) => {
    let body = '';
    request.setEncoding('utf8').on('data', (part: string) => (body += part));
    request.on('end', () => {
      seen.push({ url: request.url, headers: request.rawHeaders, body });
      response.writeHead(201, ['X-Two', 'a', 'X-Two', 'b']).end('answer');
    });
  });
  emulator.on('upgrade', (_request, socket) => {
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\nupgrade: test\r\nconnection: upgrade\r\n\r\n',
    );
    socket.pipe(socket);
  });
  port = await listen(createGuard({ host: '127.0.0.1', port: await listen(emulator) }));
});
afterEach(() => {
  vi.restoreAllMocks();
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    server.close();
  }
});

const post = (headers: http.OutgoingHttpHeaders) =>
  new Promise<http.IncomingMessage & { text: string }>((resolve, reject) => {
    http
      .request(
        { port, host: '127.0.0.1', method: 'POST', path: '/a%2Fb?x=1', headers },
        (answer) => {
          let text = '';
          answer.setEncoding('utf8').on('data', (part: string) => (text += part));
          answer.on('end', () => resolve(Object.assign(answer, { text })));
        },
      )
      .on('error', reject)
      .end('Action=CreateUser');
  });

test.each([
  ['a form on a website', { host: 'localhost:4566', origin: 'https://evil.test' }],
  ['a page without an origin', { host: 'localhost:4566', origin: 'null' }],
  ['a page on a public address', { host: 'localhost:4566', origin: 'http://203.0.113.5' }],
  ['a lookalike origin', { host: 'localhost:4566', origin: 'http://localhost.evil.test' }],
  ['a website name that leads here', { host: 'evil.test:4566' }],
  ['the same with its origin', { host: 'evil.test:4566', origin: 'http://evil.test:4566' }],
  ['a lookalike name', { host: '127.0.0.1.evil.test' }],
  ['a strange name', { host: 'evil.test/@localhost' }],
])('refuses %s', async (_name, headers) => {
  expect((await post(headers)).statusCode).toBe(403);
  expect(seen).toEqual([]);
});

test.each([
  { host: 'localhost:4566' },
  { host: '127.0.0.1:4566' },
  { host: '[::1]:4566' },
  { host: '172.22.0.2:4566' },
  { host: 'host.docker.internal:4566' },
  { host: 'bucket.s3.localhost.floci.io:4566' },
  { host: 'abc.execute-api.localhost:4566' },
  { host: 'localhost:4566', origin: 'http://localhost:5173' },
  { host: 'localhost:4566', origin: 'http://127.0.0.1:3000' },
])('lets local programs and pages through: %j', async (headers) => {
  expect((await post(headers)).statusCode).toBe(201);
});

test('changes nothing on the way', async () => {
  const answer = await post({ host: 'localhost:4566', 'X-Amz-Date': 'now' });
  expect(answer.text).toBe('answer');
  expect(answer.rawHeaders.join()).toContain('X-Two,a,X-Two,b');
  expect(seen[0]).toMatchObject({ url: '/a%2Fb?x=1', body: 'Action=CreateUser' });
  expect(seen[0]!.headers.join()).toContain('X-Amz-Date,now');
  expect(seen[0]!.headers.filter((name) => name.toLowerCase() === 'host')).toHaveLength(1);
});

const upgrade = (origin: string) =>
  new Promise<string>((resolve, reject) => {
    let text = '';
    const socket = net.connect(port, '127.0.0.1', () =>
      socket.write(
        `GET / HTTP/1.1\r\nhost: localhost\r\norigin: ${origin}\r\nupgrade: test\r\nconnection: upgrade\r\n\r\n`,
      ),
    );
    socket.setEncoding('utf8').on('data', (part: string) => {
      text += part;
      if (text.endsWith('ping')) socket.destroy();
      else if (text.startsWith('HTTP/1.1 101') && text.endsWith('\r\n\r\n')) socket.write('ping');
    });
    socket.on('close', () => resolve(text)).on('error', reject);
  });

test('guards WebSocket connections too', async () => {
  expect(await upgrade('http://localhost:5173')).toMatch(/^HTTP\/1.1 101 [^]*ping$/);
  expect(await upgrade('https://evil.test')).toMatch(/^HTTP\/1.1 403/);
});

test('delivers a complete request although the client left at once', async () => {
  const requests = Array.from({ length: 20 }, async () => {
    const socket = net.connect(port, '127.0.0.1');
    await once(socket, 'connect');
    socket.write('POST / HTTP/1.1\r\nhost: localhost\r\ncontent-length: 2\r\n\r\nhi');
    socket.destroySoon();
  });
  await Promise.all(requests);
  await vi.waitFor(() => expect(seen.filter(({ body }) => body === 'hi')).toHaveLength(20));
});

test('says so when the emulator is not there', async () => {
  port = await listen(createGuard({ host: '127.0.0.1', port: 1 }));
  expect((await post({ host: 'localhost' })).statusCode).toBe(502);
});
