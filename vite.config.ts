import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

/**
 * GitHub Pages menyajikan situs di https://<user>.github.io/<nama-repo>/.
 * Di GitHub Actions nama repo dibaca otomatis; BASE_PATH bisa dipakai untuk menimpanya
 * (mis. BASE_PATH=/ bila memakai domain sendiri).
 */
function resolveBase(): string {
  if (process.env.BASE_PATH) return process.env.BASE_PATH;
  const repo = process.env.GITHUB_REPOSITORY?.split('/')[1];
  if (!repo || repo.toLowerCase().endsWith('.github.io')) return '/';
  return `/${repo}/`;
}

export default defineConfig({
  base: resolveBase(),
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? 'dev'),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registrasi ditangani src/lib/pwa.ts: registrasi bawaan mode autoUpdate memuat ulang
      // halaman sendiri, yang bisa mengganggu kasir di tengah transaksi.
      injectRegister: false,
      includeManifestIcons: false, // sudah tercakup globPatterns
      manifest: {
        id: 'kasir-fnb',
        name: 'Kasir FnB',
        short_name: 'Kasir FnB',
        description: 'Aplikasi kasir restoran & kafe, 100% offline.',
        lang: 'id',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#0f766e',
        background_color: '#f6f5f1',
        categories: ['business', 'food'],
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webp,woff2}'],
        cleanupOutdatedCaches: true,
        // Wajib ditulis: plugin hanya mengisinya sendiri bila ia yang meregistrasi service worker.
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
