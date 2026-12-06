import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const DB_DIR = path.resolve(process.cwd(), 'data');

function getCleanSyncId(reqUrl: string): string {
  try {
    const u = new URL(reqUrl, 'http://localhost');
    return (u.searchParams.get('syncId') || 'santo-ledger').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'santo-ledger';
  } catch {
    return 'santo-ledger';
  }
}

function resolveDbFiles(syncId: string): { dataFile: string; authFile: string } {
  const dataFile =
    syncId !== 'santo-ledger' ? path.join(DB_DIR, `${syncId}.json`) : path.join(DB_DIR, 'finpulse-db.json');
  const authFile = path.join(DB_DIR, `${syncId}.auth`);
  return { dataFile, authFile };
}

function createDbMiddleware() {
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith('/api/finance-state')) {
      next();
      return;
    }

    const syncId = getCleanSyncId(req.url);
    const { dataFile, authFile } = resolveDbFiles(syncId);
    const suppliedAuth = String(req.headers['x-ledger-auth'] || '').trim();
    const newAuth = String(req.headers['x-ledger-new-auth'] || '').trim();
    const storedAuth = fs.existsSync(authFile) ? fs.readFileSync(authFile, 'utf-8').trim() : '';

    if (req.method === 'GET') {
      if (storedAuth && storedAuth !== suppliedAuth) {
        res.statusCode = 401;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ cloudConfigured: true, mode: 'disk', locked: true, error: 'Unauthorized' }));
        return;
      }

      try {
        if (fs.existsSync(dataFile)) {
          const content = fs.readFileSync(dataFile, 'utf-8');
          const parsed = JSON.parse(content);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ cloudConfigured: true, mode: 'disk', protected: Boolean(storedAuth), state: parsed }));
        } else {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ cloudConfigured: true, mode: 'disk', protected: Boolean(storedAuth), state: null }));
        }
      } catch (err) {
        res.statusCode = 500;
        res.end(JSON.stringify({ error: String(err) }));
      }
      return;
    }

    if (req.method === 'POST') {
      if (storedAuth && storedAuth !== suppliedAuth) {
        res.statusCode = 401;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: false, cloudConfigured: true, locked: true, error: 'Unauthorized' }));
        return;
      }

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
          const prev = fs.existsSync(dataFile) ? fs.readFileSync(dataFile, 'utf-8') : '';
          if (prev !== body) {
            fs.writeFileSync(dataFile, body, 'utf-8');
          }
          if (newAuth) {
            fs.writeFileSync(authFile, newAuth, 'utf-8');
          } else if (!storedAuth && suppliedAuth) {
            fs.writeFileSync(authFile, suppliedAuth, 'utf-8');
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
