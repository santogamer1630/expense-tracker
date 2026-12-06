import type { IncomingMessage, ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { GET as aiGet, POST as aiPost } from './api/ai.ts';
import { GET as authGet, POST as authPost } from './api/auth.ts';
import { DELETE as stateDelete, GET as stateGet, POST as statePost } from './api/finance-state.ts';

async function nodeReqToWebRequest(req: IncomingMessage): Promise<Request> {
  const host = req.headers.host || 'localhost:5173';
  const url = new URL(req.url || '/', `http://${host}`);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v !== undefined) {
      headers.set(k, Array.isArray(v) ? v.join(', ') : v);
    }
  }

  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') {
    return new Request(url.toString(), { method, headers });
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const body = Buffer.concat(chunks).toString('utf-8');
  return new Request(url.toString(), body ? { method, headers, body } : { method, headers });
}

async function writeWebResponse(res: ServerResponse, webRes: Response): Promise<void> {
  res.statusCode = webRes.status;
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') {
      const existing = res.getHeader('Set-Cookie');
      if (Array.isArray(existing)) {
        res.setHeader('Set-Cookie', [...existing, value]);
      } else if (existing) {
        res.setHeader('Set-Cookie', [String(existing), value]);
      } else {
        res.setHeader('Set-Cookie', value);
      }
    } else {
      res.setHeader(key, value);
    }
  });
  const text = await webRes.text();
  res.end(text);
}

function createApiMiddleware() {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith('/api/')) {
      next();
      return;
    }

    const method = (req.method || 'GET').toUpperCase();
    const webReq = await nodeReqToWebRequest(req);

    const pathname = new URL(req.url, 'http://localhost').pathname;
    let webRes: Response | null = null;
    if (pathname === '/api/auth') {
      webRes = method === 'GET' ? await authGet(webReq) : method === 'POST' ? await authPost(webReq) : null;
    } else if (pathname === '/api/ai') {
      webRes = method === 'GET' ? await aiGet(webReq) : method === 'POST' ? await aiPost(webReq) : null;
    } else if (pathname === '/api/finance-state') {
      webRes =
        method === 'GET'
          ? await stateGet(webReq)
          : method === 'POST'
            ? await statePost(webReq)
            : method === 'DELETE'
              ? await stateDelete(webReq)
              : null;
    }

    if (!webRes) {
      res.statusCode = 405;
      res.end(JSON.stringify({ error: 'Method Not Allowed' }));
      return;
    }

    await writeWebResponse(res, webRes);
  };
}

function localApiPlugin(): Plugin {
  return {
    name: 'local-secure-api',
    configureServer(server) {
      server.middlewares.use(createApiMiddleware());
    },
    configurePreviewServer(server) {
      server.middlewares.use(createApiMiddleware());
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), localApiPlugin()],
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
