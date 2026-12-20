import react from '@vitejs/plugin-react'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import { resolve } from 'path'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()]
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src'),
        '@shared': resolve('src/shared')
      }
    },
    plugins: [react()],
    build: {
      minify: 'esbuild',
      cssMinify: true,
      target: 'esnext',
      chunkSizeWarningLimit: 800,
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          dashboard: resolve(__dirname, 'src/renderer/dashboard.html'),
          regionSelector: resolve(__dirname, 'src/renderer/region-selector.html'),
          screenPreview: resolve(__dirname, 'src/renderer/screen-preview.html')
        }
      }
    }
  }
})
