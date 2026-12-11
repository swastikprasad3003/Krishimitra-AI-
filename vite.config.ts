import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.join(rootDir, 'src');
const EDITABLE_EXT = new Set(['.ts', '.tsx', '.css', '.json']);

async function listSourceFiles(dir = SRC_DIR, prefix = 'src'): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const rel = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      files.push(...(await listSourceFiles(path.join(dir, entry.name), rel)));
    } else if (EDITABLE_EXT.has(path.extname(entry.name))) {
      files.push(rel);
    }
  }
  return files.sort((a, b) => a.localeCompare(b));
}

function resolveSafe(relPath: string): string | null {
  const normalised = relPath.replace(/^\/+/, '');
  const abs = path.resolve(rootDir, normalised);
  const withinSrc = abs === SRC_DIR || abs.startsWith(SRC_DIR + path.sep);
  if (!withinSrc || !EDITABLE_EXT.has(path.extname(abs))) return null;
  return abs;
}

function readBody(req: import('node:http').IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 2_000_000) reject(new Error('Payload too large'));
    });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

/**
 * Dev-only source editor API used by the in-app "Edit Code" drawer.
 * Reads and writes files inside src/ so HMR applies changes live.
 */
function sourceEditorPlugin(): Plugin {
  return {
    name: 'signal-truth-source-editor',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__editor', async (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const send = (status: number, payload: unknown) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify(payload));
        };

        try {
          if (url.pathname === '/files' && req.method === 'GET') {
            send(200, { files: await listSourceFiles() });
            return;
          }

          if (url.pathname === '/file' && req.method === 'GET') {
            const abs = resolveSafe(url.searchParams.get('path') ?? '');
            if (!abs) {
              send(400, { error: 'Path is not an editable file inside src/.' });
              return;
            }
            send(200, { path: url.searchParams.get('path'), content: await fs.readFile(abs, 'utf8') });
            return;
          }

          if (url.pathname === '/file' && req.method === 'POST') {
            const raw = await readBody(req);
            const parsed = JSON.parse(raw || '{}') as { path?: string; content?: string };
            const abs = resolveSafe(parsed.path ?? '');
            if (!abs) {
              send(400, { error: 'Path is not an editable file inside src/.' });
              return;
            }
            if (typeof parsed.content !== 'string') {
              send(400, { error: 'Missing content.' });
              return;
            }
            await fs.writeFile(abs, parsed.content, 'utf8');
            send(200, { ok: true, savedAt: new Date().toISOString() });
            return;
          }

          send(404, { error: 'Unknown editor endpoint.' });
        } catch (err) {
          send(500, { error: err instanceof Error ? err.message : 'Editor request failed.' });
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), sourceEditorPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  resolve: {
    alias: {
      // Type-only shim: App.tsx imports `User` from 'firebase/auth'.
      'firebase/auth': path.join(rootDir, 'src/lib/firebaseAuthShim.ts'),
    },
  },
});
