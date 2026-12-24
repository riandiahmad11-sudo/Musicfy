import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const ROOT_DIR = import.meta.dirname;

function readAppPackageMeta(): {version: string; releaseNotes: string} {
  const envTag = (process.env.VITE_APP_VERSION || process.env.RELEASE_TAG || '')
    .trim()
    .replace(/^v/i, '');
  try {
    const pkgRaw = fs.readFileSync(path.resolve(ROOT_DIR, 'package.json'), 'utf-8');
    const pkg = JSON.parse(pkgRaw) as {version?: string; releaseNotes?: string};
    return {
      version: envTag || (pkg.version || '1.3.0').trim().replace(/^v/i, ''),
      releaseNotes:
        (pkg.releaseNotes || '').trim() ||
        'Pembaruan stabilitas pemutar penuh, video clip, dukungan aplikasi Android & iOS, serta peningkatan performa.',
    };
  } catch {
    return {
      version: envTag || '1.3.0',
      releaseNotes: 'Pembaruan terbaru aplikasi Musicfy.',
    };
  }
}

export default defineConfig(({command}) => {
  const {version, releaseNotes} = readAppPackageMeta();
  const shortSha = (process.env.GITHUB_SHA || process.env.VITE_GIT_SHA || '').trim().slice(0, 7);
  const now = new Date();
  const stamp = [
    now.getUTCFullYear(),
    String(now.getUTCMonth() + 1).padStart(2, '0'),
    String(now.getUTCDate()).padStart(2, '0'),
    String(now.getUTCHours()).padStart(2, '0'),
    String(now.getUTCMinutes()).padStart(2, '0'),
  ].join('');
  const buildId =
    command === 'serve'
      ? `${version}-dev`
      : shortSha
      ? `${version}+${shortSha}`
      : `${version}+${stamp}`;
  const releasedAt = now.toISOString();

  const versionPayload = JSON.stringify(
    {
      version,
      buildId,
      releasedAt,
      notes: releaseNotes,
    },
    null,
    2
  );

  const rawBase = (process.env.VITE_BASE_PATH || '/').trim();
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  return {
    base,
    define: {
      __APP_VERSION__: JSON.stringify(version),
      __APP_BUILD_ID__: JSON.stringify(buildId),
      __APP_RELEASED_AT__: JSON.stringify(releasedAt),
      __APP_RELEASE_NOTES__: JSON.stringify(releaseNotes),
    },
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: base,
          name: 'Musicfy — Streaming Musik & Podcast',
          short_name: 'Musicfy',
          description:
            'Platform streaming musik lossless Musicfy dengan lirik sinkron real-time, podcast, mode offline, daftar putar kolaboratif, dan studio AI.',
          theme_color: '#FF5A00',
          background_color: '#0D0E12',
          display: 'standalone',
          display_override: ['standalone', 'minimal-ui'],
          orientation: 'any',
          start_url: base,
          scope: base,
          lang: 'id',
          categories: ['music', 'entertainment'],
          icons: [
            {
              src: `${base}pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: `${base}pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,jpeg,webp,svg,woff,woff2}'],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          navigateFallback: `${base}index.html`,
          navigateFallbackDenylist: [
            /\/api\//,
            /\/version\.json/,
            /\/sw\.js/,
            /\/manifest\.webmanifest/,
          ],
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
              handler: 'NetworkOnly',
            },
            {
              urlPattern: ({ url }) => url.pathname.endsWith('/version.json'),
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: false,
        },
      }),
      {
        name: 'emit-app-version-json',
        configureServer(server) {
          server.middlewares.use('/version.json', (_req, res) => {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            res.end(versionPayload);
          });
        },
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(ROOT_DIR, 'dist');
          if (fs.existsSync(distDir)) {
            fs.writeFileSync(path.join(distDir, 'version.json'), versionPayload, 'utf-8');
            fs.writeFileSync(path.join(distDir, '.nojekyll'), '', 'utf-8');
            const builtIndex = path.join(distDir, 'index.html');
            if (fs.existsSync(builtIndex)) {
              fs.copyFileSync(builtIndex, path.join(distDir, '404.html'));
            }
          }
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(ROOT_DIR, 'dist');
          const srcAssets = path.resolve(ROOT_DIR, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': ROOT_DIR,
      },
    },
    build: {
      sourcemap: false,
      rollupOptions: {
        output: {
          entryFileNames: 'assets/[hash].js',
          chunkFileNames: 'assets/[hash].js',
          assetFileNames: 'assets/[hash][extname]',
          manualChunks(id) {
            if (id.includes('node_modules')) {
              if (id.includes('/react-dom/') || id.includes('/react/')) {
                return 'm-core';
              }
              if (id.includes('/firebase/') || id.includes('/@firebase/')) {
                return 'm-sync';
              }
              if (id.includes('/lucide-react/')) {
                return 'm-ui';
              }
            }
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
