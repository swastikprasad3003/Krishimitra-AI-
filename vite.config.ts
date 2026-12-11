import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.join(rootDir, 'src');
const EDITABLE_EXT = new Set(['.ts', '.tsx', '.css', '.json']);

/**
 * Session key shared with `src/App.tsx` (writeSessionSkipIntro) and
 * `src/intro/ScrollIntro.tsx`. Used here only to decide whether the cinematic
 * intro — and therefore its poster — will be shown on this page load.
 */
const SKIP_INTRO_SESSION_KEY = 'signaltruth_skip_intro';

const INTRO_TEXTURE_FILES = [
  'poster.jpg',
  'poster-sm.jpg',
  '4k/day.jpg',
  '4k/night.jpg',
  '4k/clouds.jpg',
  '4k/water.jpg',
  '4k/bump.jpg',
  '2k/day.jpg',
  '2k/night.jpg',
  '2k/clouds.jpg',
  '2k/water.jpg',
  '2k/bump.jpg',
];

/* -------------------------------------------------------------------------- */
/*                             Dev source editor                              */
/* -------------------------------------------------------------------------- */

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

/* -------------------------------------------------------------------------- */
/*                         Cinematic intro asset layer                        */
/* -------------------------------------------------------------------------- */

/**
 * The scroll intro ships ~5.4 MB of Earth textures in `public/`. Three things
 * belong to the build and therefore to this file:
 *
 *  1. Fail loudly (warn) if a texture set is missing, instead of shipping an
 *     intro that silently falls back to the poster.
 *  2. Only preload the poster when the intro is actually going to play. The
 *     decision lives in sessionStorage, so it has to happen in a tiny inline
 *     script before the poster <img> is rendered by React.
 *  3. Keep zero-config static hosting honest: the paths below are the exact
 *     URLs the Three.js loader requests at runtime.
 */
function cinematicIntroAssetsPlugin(): Plugin {
  const textureDir = path.join(rootDir, 'public', 'textures', 'earth');

  const missingTextures = () =>
    INTRO_TEXTURE_FILES.filter((file) => !existsSync(path.join(textureDir, file)));

  return {
    name: 'signal-truth-intro-assets',
    buildStart() {
      const missing = missingTextures();
      if (missing.length > 0) {
        this.warn(
          `Cinematic intro textures missing from public/textures/earth: ${missing.join(', ')}. ` +
            'The intro will fall back to the baked poster. Restore them or regenerate with scripts/make_poster.py.',
        );
      }
    },
    configureServer(server) {
      const missing = missingTextures();
      if (missing.length > 0) {
        server.config.logger.warn(
          `[intro] ${missing.length} Earth texture file(s) missing — the globe will show the poster instead.`,
        );
      }
      // Public assets are re-served on every dev request otherwise.
      server.middlewares.use('/textures', (_req, res, next) => {
        res.setHeader('Cache-Control', 'public, max-age=3600');
        next();
      });
    },
    transformIndexHtml() {
      // Inline, because the decision depends on sessionStorage and must run
      // before the browser starts fetching the intro's poster image.
      const preloadScript = `
(function () {
  try {
    if (sessionStorage.getItem('${SKIP_INTRO_SESSION_KEY}') === '1') return;
    var small = window.matchMedia && window.matchMedia('(max-width: 820px)').matches;
    var link = document.createElement('link');
    link.rel = 'preload';
    link.as = 'image';
    link.href = small ? '/textures/earth/poster-sm.jpg' : '/textures/earth/poster.jpg';
    link.setAttribute('fetchpriority', 'high');
    document.head.appendChild(link);
  } catch (error) {
    /* storage blocked — the intro still renders, just one round-trip later */
  }
})();`.trim();

      return [
        {
          tag: 'script',
          children: preloadScript,
          injectTo: 'head' as const,
        },
      ];
    },
  };
}

/* -------------------------------------------------------------------------- */
/*                                   Config                                   */
/* -------------------------------------------------------------------------- */

export default defineConfig({
  plugins: [react(), sourceEditorPlugin(), cinematicIntroAssetsPlugin()],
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
  build: {
    rollupOptions: {
      output: {
        /**
         * Three.js (~700 kB raw) is the heaviest dependency in the bundle. It is
         * used by the intro globe and by the dashboard's EarthRadar3D, so it is
         * split into its own long-lived chunk: a UI deploy no longer invalidates
         * it, and the intro's own modules ride along separately.
         */
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (/node_modules[\\/]three[\\/]/.test(id)) return 'three';
            if (/node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react-vendor';
            return undefined;
          }
          if (/src[\\/]intro[\\/]/.test(id)) return 'intro';
          return undefined;
        },
      },
    },
  },
});
