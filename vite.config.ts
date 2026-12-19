import tailwindcss from '@tailwindcss/vite';
import {compile as compileTailwind} from '@tailwindcss/node';
import {Scanner} from '@tailwindcss/oxide';
import react from '@vitejs/plugin-react';
import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import {defineConfig, type Plugin} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

async function buildStandaloneBunnyHtml(rootDir: string): Promise<string> {
  const entryPath = path.resolve(rootDir, 'src/standalone-entry.tsx');
  const cssPath = path.resolve(rootDir, 'src/index.css');

  const [jsResult, rawCss] = await Promise.all([
    esbuild.build({
      entryPoints: [entryPath],
      bundle: true,
      minify: true,
      write: false,
      format: 'iife',
      jsx: 'automatic',
      platform: 'browser',
      target: ['es2020'],
      loader: {
        '.jpg': 'dataurl',
        '.jpeg': 'dataurl',
        '.png': 'dataurl',
        '.svg': 'dataurl',
      },
      define: {
        'process.env.NODE_ENV': '"production"',
      },
    }),
    fs.promises.readFile(cssPath, 'utf8'),
  ]);

  const scanner = new Scanner({
    sources: [{base: path.resolve(rootDir, 'src'), pattern: '**/*.{ts,tsx}', negated: false}],
  });
  const candidates = scanner.scan();
  const compiledCss = await compileTailwind(rawCss, {
    base: rootDir,
    onDependency() {},
  });
  const cssOut = compiledCss.build(candidates);
  const jsOut = jsResult.outputFiles[0]?.text ?? '';

  const safeCss = cssOut.replace(/<\/style/gi, '<\\/style');
  const safeJs = jsOut.replace(/<\/script/gi, '<\\/script');

  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
    <title>لعبة الأرنب ومغامرة العوالم — النسخة الكاملة</title>
    <style>${safeCss}</style>
  </head>
  <body class="bg-[#0B0D14] text-[#F4F5F8] antialiased">
    <div id="root"></div>
    <script>${safeJs}</script>
  </body>
</html>`;
}

function standaloneBunnyGamePlugin(rootDir: string): Plugin {
  let cachedHtml: string | null = null;

  return {
    name: 'standalone-bunny-game-html',
    configureServer(server) {
      server.middlewares.use('/bunny-worlds-standalone.html', async (_req, res, next) => {
        try {
          if (!cachedHtml) {
            cachedHtml = await buildStandaloneBunnyHtml(rootDir);
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(cachedHtml);
        } catch (err) {
          next(err);
        }
      });
    },
    async closeBundle(error?: Error) {
      if (error) {
        return;
      }
      const distDir = path.resolve(rootDir, 'dist');
      if (!fs.existsSync(distDir)) {
        return;
      }
      const html = await buildStandaloneBunnyHtml(rootDir);
      await fs.promises.writeFile(
        path.resolve(distDir, 'bunny-worlds-standalone.html'),
        html,
        'utf8',
      );
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['apple-touch-icon.png', 'icon.svg', 'pwa-192x192.png', 'pwa-512x512.png'],
        manifest: {
          id: '/',
          name: 'BIBICH — الأرنب وطور الرعب أونلاين',
          short_name: 'BIBICH',
          description: 'العب الأرنب 2D وطور الرعب 3D أونلاين مع الأصدقاء، مع حسابات ودردشة مثل واتساب.',
          theme_color: '#0B0D14',
          background_color: '#0B0D14',
          display: 'standalone',
          orientation: 'any',
          lang: 'ar',
          dir: 'rtl',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,woff,woff2}'],
          globIgnores: ['**/bunny-worlds-standalone.html'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api/,
            /^\/ws/,
            /^\/auth\//,
            /^\/__\//,
            /bunny-worlds-standalone\.html/,
          ],
          runtimeCaching: [
            {
              urlPattern: ({url}) =>
                url.pathname.startsWith('/api/') ||
                url.pathname.startsWith('/ws/') ||
                url.pathname.startsWith('/__/'),
              handler: 'NetworkOnly',
            },
            {
              urlPattern: ({url}) => {
                const host = url.hostname;
                if (host === 'fonts.googleapis.com' || host === 'fonts.gstatic.com') {
                  return false;
                }
                return (
                  host.endsWith('firebaseapp.com') ||
                  host.endsWith('firebaseio.com') ||
                  host.endsWith('googleapis.com') ||
                  host === 'accounts.google.com' ||
                  host === 'apis.google.com' ||
                  host === 'www.gstatic.com' ||
                  host === 'ssl.gstatic.com'
                );
              },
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
          type: 'module',
        },
      }),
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
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      standaloneBunnyGamePlugin(__dirname),
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
      forwardConsole: process.env.DISABLE_HMR === 'true' ? false : undefined,
    },
  };
});
