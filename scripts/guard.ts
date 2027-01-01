// Stands in front of the emulator, which answers any website. Runs in a container: see compose.yaml.
import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';

// Names that always lead to this computer. The last two are public names for 127.0.0.1.
const localNames = ['localhost', 'localhost.floci.io', 'localhost.localstack.cloud'];

function isLocal(hostname: string): boolean {
  return (
    localNames.some((name) => hostname === name || hostname.endsWith(`.${name}`)) ||
    hostname === '[::1]' ||
    (net.isIPv4(hostname) && hostname.startsWith('127.'))
  );
}

/** Says why a request may come from a website, or nothing when it may pass. */
export function refusal({ host, origin }: http.IncomingHttpHeaders): string | undefined {
  // A website can point its own name at this computer, but not a bare address or these names.
  const hostname = URL.parse(`http://${host}`)?.hostname ?? '';
  const isAddress = net.isIP(hostname.replace(/^\[|\]$/g, '')) !== 0;
  if (!isLocal(hostname) && !isAddress && hostname !== 'host.docker.internal') {
    return 'The Host header is not a local name.';
  }
  // Browsers add it to every request that can change something. Other programs leave it out.
  if (origin !== undefined && !isLocal(URL.parse(origin)?.hostname ?? '')) {
    return 'Requests from websites are not allowed.';
  }
  return undefined;
}

export function createGuard(target: { host: string; port: number }): http.Server {
  // Headers pass as they came, because signatures cover them.
  const forward = ({ method, url, rawHeaders }: http.IncomingMessage) =>
    http.request({ ...target, method, path: url, headers: rawHeaders, agent: false });
  const refuse = ({ method, headers }: http.IncomingMessage, reason: string) =>
    console.warn(
      `Refused ${method} ${JSON.stringify({ host: headers.host, origin: headers.origin })}: ${reason}`,
    );

  const server = http.createServer((request, response) => {
    const reason = refusal(request.headers);
    if (reason) {
      refuse(request, reason);
      response.writeHead(403, { 'content-type': 'text/plain', connection: 'close' });
      response.end(`${reason}\n`);
      return;
    }
    const upstream = forward(request);
    upstream.on('response', (answer) => {
      response.sendDate = false;
      response.writeHead(answer.statusCode!, answer.statusMessage, answer.rawHeaders);
      answer.on('error', () => response.destroy());
      answer.pipe(response);
    });
    upstream.on('error', () => {
      // Dropping the connection tells the client that its request may or may not have worked.
      if (response.headersSent || upstream.reusedSocket) return response.destroy();
      response
        .writeHead(502, { 'content-type': 'text/plain' })
        .end('The emulator did not answer.\n');
    });
    response.on('close', () => {
      // A complete request still reaches the emulator, as it would without the guard.
      if (request.complete && !upstream.writableFinished) {
        upstream.once('finish', () => upstream.destroy());
      } else upstream.destroy();
    });
    request.pipe(upstream);
  });

  server.on('upgrade', (request: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    socket.on('error', () => socket.destroy());
    const reason = refusal(request.headers);
    if (reason) {
      refuse(request, reason);
      socket.end('HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n');
      return;
    }
    const upstream = forward(request);
    const start = ({ statusCode, statusMessage, rawHeaders }: http.IncomingMessage) => {
      const lines = [`HTTP/1.1 ${statusCode} ${statusMessage}`];
      for (let i = 0; i < rawHeaders.length; i += 2)
        lines.push(`${rawHeaders[i]}: ${rawHeaders[i + 1]}`);
      socket.write(`${lines.join('\r\n')}\r\n\r\n`);
    };
    upstream.on('upgrade', (answer, other, rest) => {
      start(answer);
      socket.write(rest);
      other.write(head);
      other.on('error', () => socket.destroy()).on('close', () => socket.destroy());
      socket.on('close', () => other.destroy());
      other.pipe(socket).pipe(other);
    });
    upstream.on('response', (answer) => {
      answer.resume();
      socket.end(
        `HTTP/1.1 ${answer.statusCode} ${answer.statusMessage}\r\nconnection: close\r\n\r\n`,
      );
    });
    upstream.on('error', () => socket.destroy());
    upstream.end();
  });

  // Large uploads and long function calls take their time, and clients may keep connections open.
  server.requestTimeout = 0;
  server.keepAliveTimeout = 0;
  return server;
}

if (process.env.GUARD_TARGET) {
  createGuard({ host: process.env.GUARD_TARGET, port: 4566 }).listen(4566);
  process.once('SIGTERM', () => process.exit());
}
