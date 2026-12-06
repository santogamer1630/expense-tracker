import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const DB_DIR = path.resolve(process.cwd(), 'data');

function resolveDbFile(reqUrl: string): string {
  try {
    const u = new URL(reqUrl, 'http://localhost');
    const syncId = (u.searchParams.get('syncId') || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (syncId && syncId !== 'santo-ledger') {
      return path.join(DB_DIR, `${syncId}.json`);
    }
  } catch {
    // default
  }
  return path.join(DB_DIR, 'finpulse-db.json');
}

function createDbMiddleware() {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith('/api/finance-state')) {
      next();
      return;
    }

    const dbFile = resolveDbFile(req.url);

    if (req.method === 'GET') {
      try {
        if (fs.existsSync(dbFile)) {
          const content = fs.readFileSync(dbFile, 'utf-8');
          const parsed = JSON.parse(content);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ cloudConfigured: true, mode: 'disk', state: parsed }));
        } else {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ cloudConfigured: true, mode: 'disk', state: null }));
        }
      } catch (err) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: String(err) }));
      }
      return;
    }

    if (req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          JSON.parse(body); // validate JSON
          if (!fs.existsSync(DB_DIR)) {
            fs.mkdirSync(DB_DIR, { recursive: true });
          }
          const prev = fs.existsSync(dbFile) ? fs.readFileSync(dbFile, 'utf-8') : '';
          if (prev !== body) {
            fs.writeFileSync(dbFile, body, 'utf-8');
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true, cloudConfigured: true, mode: 'disk', savedAt: new Date().toISOString() }));
        } catch (err) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: String(err) }));
        }
      });
      return;
    }

    next();
  };
}

function localFinanceDbPlugin(): Plugin {
  return {
    name: 'local-finance-db',
    configureServer(server) {
      server.middlewares.use(createDbMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createDbMiddleware());
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), localFinanceDbPlugin()],
  server: {
    host: true,
    watch: {
      ignored: ['**/data/**'],
    },
  },
  preview: {
    host: true,
  },
});
