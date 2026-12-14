import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import JSZip from 'jszip';
import path from 'path';
import {build, defineConfig, type Plugin} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

const CF_ZIP_FILENAME = 'signet-pdf-pro-cloudflare-pages.zip';

async function createZipFromDistDir(distDir: string): Promise<Buffer> {
  const zip = new JSZip();
  const walk = (dir: string, relBase = '') => {
    const entries = fs.readdirSync(dir, {withFileTypes: true});
    for (const entry of entries) {
      if (entry.name === CF_ZIP_FILENAME || entry.name.endsWith('.zip')) continue;
      const fullPath = path.join(dir, entry.name);
      const relPath = relBase ? `${relBase}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(fullPath, relPath);
      } else if (entry.isFile()) {
        zip.file(relPath, fs.readFileSync(fullPath));
      }
    }
  };
  walk(distDir);
  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: {level: 9},
  });
}

const SRC_ZIP_FILENAME = 'signet-pdf-pro-complete-github-source.zip';

async function createCompleteSourceZipBuffer(rootDir: string): Promise<Buffer> {
  const zip = new JSZip();
  const ignoreDirs = new Set([
    'node_modules',
    'dist',
    '.git',
    '.cloudflare-bundle',
    'dev-dist',
    'android',
  ]);
  const addDir = (dir: string, relPath = '') => {
    const entries = fs.readdirSync(dir, {withFileTypes: true});
    for (const e of entries) {
      if (ignoreDirs.has(e.name)) continue;
      const full = path.join(dir, e.name);
      const rel = relPath ? `${relPath}/${e.name}` : e.name;
      if (e.isDirectory()) {
        addDir(full, rel);
      } else if (e.isFile()) {
        zip.file(rel, fs.readFileSync(full));
      }
    }
  };
  addDir(rootDir);
  return zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: {level: 9},
  });
}

function cloudflarePagesZipPlugin(): Plugin {
  const distDir = path.resolve(__dirname, 'dist');
  const cacheDir = path.resolve(__dirname, '.cloudflare-bundle');
  const cachedZipPath = path.join(cacheDir, CF_ZIP_FILENAME);
  const distZipPath = path.join(distDir, CF_ZIP_FILENAME);

  return {
    name: 'cloudflare-pages-zip',
    enforce: 'post',
    closeBundle: {
      order: 'post',
      async handler(error?: Error) {
        if (error || !fs.existsSync(distDir)) {
          return;
        }
        const zipBuffer = await createZipFromDistDir(distDir);
        fs.mkdirSync(cacheDir, {recursive: true});
        fs.writeFileSync(cachedZipPath, zipBuffer);
        fs.writeFileSync(distZipPath, zipBuffer);
      },
    },
    configureServer(server) {
      server.middlewares.use(`/${CF_ZIP_FILENAME}`, async (_req, res, next) => {
        try {
          if (!fs.existsSync(cachedZipPath)) {
            await build({configFile: path.resolve(__dirname, 'vite.config.ts'), logLevel: 'silent'});
          }
          if (!fs.existsSync(cachedZipPath)) {
            next();
            return;
          }
          const buf = fs.readFileSync(cachedZipPath);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/zip');
          res.setHeader('Content-Disposition', `attachment; filename="${CF_ZIP_FILENAME}"`);
          res.setHeader('Content-Length', String(buf.length));
          res.setHeader('Cache-Control', 'no-store');
          res.end(buf);
        } catch (err) {
          console.error('Failed to prepare Cloudflare Pages ZIP:', err);
          res.statusCode = 500;
          res.end('Failed to build deployment archive');
        }
      });

      server.middlewares.use(`/${SRC_ZIP_FILENAME}`, async (_req, res) => {
        try {
          const buf = await createCompleteSourceZipBuffer(__dirname);
          fs.mkdirSync(cacheDir, {recursive: true});
          fs.writeFileSync(path.join(cacheDir, SRC_ZIP_FILENAME), buf);
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/zip');
          res.setHeader('Content-Disposition', `attachment; filename="${SRC_ZIP_FILENAME}"`);
          res.setHeader('Content-Length', String(buf.length));
          res.setHeader('Cache-Control', 'no-store');
          res.end(buf);
        } catch (err) {
          console.error('Failed to build GitHub source ZIP:', err);
          res.statusCode = 500;
          res.end('Failed to build GitHub source ZIP');
        }
      });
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
        useCredentials: true,
        includeAssets: [
          'icon.svg',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'Signet PDF Pro',
          short_name: 'Signet PDF',
          description:
            'Professional PDF studio for editing text, annotating, signing, organizing pages, redacting, and exporting.',
          theme_color: '#DC2626',
          background_color: '#0F172A',
          display: 'standalone',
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
          file_handlers: [
            {
              action: '/',
              accept: {
                'application/pdf': ['.pdf'],
              },
            },
          ],
        },
        workbox: {
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          globPatterns: ['**/*.{js,mjs,css,html,ico,png,svg,woff,woff2}'],
          runtimeCaching: [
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
          enabled: true,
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
      cloudflarePagesZipPlugin(),
      {
        name: 'complete-github-source-zip',
        apply: 'build',
        closeBundle: {
          order: 'post',
          async handler(error?: Error) {
            if (error) return;
            try {
              const distDir = path.resolve(__dirname, 'dist');
              fs.mkdirSync(distDir, {recursive: true});
              const buf = await createCompleteSourceZipBuffer(__dirname);
              fs.writeFileSync(path.join(distDir, SRC_ZIP_FILENAME), buf);
            } catch (e) {
              console.error('Failed to create complete source zip:', e);
            }
          },
        },
      },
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
    },
  };
});
