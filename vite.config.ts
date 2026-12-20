/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';
import { alphaTab } from '@coderline/alphatab-vite';

export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  plugins: [
    svelte(),
    alphaTab({ assetOutputDir: false }),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Songbook',
        short_name: 'Songbook',
        description: 'Personal, ad-free guitar songbook',
        display: 'standalone',
        orientation: 'any',
        start_url: './',
        scope: './',
        background_color: '#111114',
        theme_color: '#111114',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        globIgnores: ['**/alphatab/**'],
        navigateFallback: 'index.html',
        maximumFileSizeToCacheInBytes: 3_000_000,
        runtimeCaching: [
          { urlPattern: /\/alphatab\//, handler: 'CacheFirst', options: { cacheName: 'alphatab', expiration: { maxEntries: 20 } } },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    coverage: { include: ['src/core/**'], reporter: ['text-summary', 'text'] },
  },
});
