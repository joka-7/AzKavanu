import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // Relative base so the build can be served from any static path (e.g. GitHub Pages).
  base: './',
  build: {
    rolldownOptions: {
      output: {
        // The calendar libraries are most of the download and change rarely: their own chunk stays
        // cached across app updates. React likewise.
        codeSplitting: {
          groups: [
            { name: 'hebcal', test: /node_modules[\\/]@hebcal[\\/]/ },
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
          ],
        },
      },
    },
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'privacy.html'],
      workbox: {
        // Only the Latin and Hebrew font subsets are precached; the others stay online-only.
        globPatterns: ['**/*.{js,css,html,svg,png}', '**/*-{latin,hebrew}-wght-normal*.woff2'],
        importScripts: ['sw-notify.js'],
        // Only the app's own address opens offline-first; any other goes to the server, which answers with 404.html.
        navigateFallbackAllowlist: [/\/(?:index\.html)?(?:\?.*)?$/],
      },
      manifest: {
        name: 'Az Kavanu · אז קבענו',
        short_name: 'Az Kavanu',
        description: 'Study tracking and scheduling, stored in your own Google Drive.',
        theme_color: '#27408b',
        background_color: '#f6f4ef',
        display: 'standalone',
        start_url: '.',
        icons: [
          { src: 'web-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'web-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'web-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
});
