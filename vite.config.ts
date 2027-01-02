import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'King of Trade',
        short_name: 'KingOfTrade',
        description: 'BIST, Emtia, Döviz ve Sentetik TR finansal terminal',
        theme_color: '#0f131a',
        background_color: '#0f131a',
        display: 'standalone',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png}'],
        // Pine motoru (825 KB) yalnızca kullanılınca indirilir ve saklanır; her sürümde herkese yeniden indirilmez
        globIgnores: ['**/pinets*'],
        runtimeCaching: [{ urlPattern: /assets\/pinets.*\.js$/, handler: 'CacheFirst', options: { cacheName: 'pine', expiration: { maxEntries: 2 } } }],
      },
    }),
  ],
  // Nadiren değişen kütüphaneler ayrı dosyada: sürüm güncellemesinde yeniden indirilmez
  build: { chunkSizeWarningLimit: 1500, rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom', 'zustand'], klinecharts: ['klinecharts'] } } } },
})
