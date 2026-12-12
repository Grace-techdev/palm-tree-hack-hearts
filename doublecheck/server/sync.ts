// Tiny state relay for the demo: a phone and the big screen share one room.
// It stores the latest snapshot per room in memory and pushes it to every
// other client in that room over Server-Sent Events. No database, no auth.
import type { Plugin } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import os from 'node:os';

interface Room {
  rev: number;
  body: string | null;
  clients: Set<ServerResponse>;
}

const rooms = new Map<string, Room>();

function room(name: string): Room {
  let r = rooms.get(name);
  if (!r) {
    r = { rev: 0, body: null, clients: new Set() };
    rooms.set(name, r);
  }
  return r;
}

function lanAddress(): string | null {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return null;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 2_000_000) reject(new Error('too large'));
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function handler(port: () => number) {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (!url.pathname.startsWith('/api/')) return next();
    const name = (url.searchParams.get('room') ?? 'stage').slice(0, 40);

    if (url.pathname === '/api/info') {
      const ip = lanAddress();
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ lanUrl: ip ? `http://${ip}:${port()}` : null }));
      return;
    }

    if (url.pathname === '/api/state' && req.method === 'GET') {
      const r = room(name);
      res.setHeader('Content-Type', 'application/json');
      res.end(r.body ?? 'null');
      return;
    }

    if (url.pathname === '/api/state' && req.method === 'POST') {
      try {
        const body = await readBody(req);
        const parsed = JSON.parse(body) as { rev?: number };
        const r = room(name);
        r.rev = parsed.rev ?? r.rev + 1;
        r.body = body;
        for (const client of r.clients) client.write(`data: ${body}\n\n`);
        res.setHeader('Content-Type', 'application/json');
        res.end('{"ok":true}');
      } catch {
        res.statusCode = 400;
        res.end('{"ok":false}');
      }
      return;
    }

    if (url.pathname === '/api/events') {
      const r = room(name);
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 1500\n\n');
      if (r.body) res.write(`data: ${r.body}\n\n`);
      r.clients.add(res);
      const ping = setInterval(() => res.write(': ping\n\n'), 20000);
      req.on('close', () => {
        clearInterval(ping);
        r.clients.delete(res);
      });
      return;
    }

    res.statusCode = 404;
    res.end('{"ok":false}');
  };
}

export function syncPlugin(): Plugin {
  return {
    name: 'double-check-sync',
    configureServer(server) {
      server.middlewares.use(handler(() => server.config.server.port ?? 5185));
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler(() => server.config.preview.port ?? 5185));
    },
  };
}
