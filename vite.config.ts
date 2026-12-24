import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['plus-icon.svg'],
      manifest: {
        id: '/',
        name: 'PLUS SIGNALS',
        short_name: 'PLUS SIGNALS',
        description: 'Independent Pocket Option signal analysis and performance tracking.',
        lang: 'en',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#0b1425',
        background_color: '#0b1425',
        categories: ['finance', 'utilities'],
        icons: [
          { src: '/plus-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }
        ]
      }
    })
  ]
});
