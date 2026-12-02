import { resolve } from 'node:path'

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Tailwind v4 scans from Vite's `root` (`src/web`), which would otherwise skip
 * `src/renderer/src`. Inject `@source "../";` into `theme.css` at build time so
 * upstream `theme.css` stays untouched while every renderer utility class compiles.
 */
function tailwindRendererSourcePlugin(): Plugin {
  return {
    name: 'midea-web-tailwind-renderer-source',
    enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/src/renderer/src/styles/theme.css') && !code.includes('@source')) {
        return code.replace("@import 'tailwindcss';", "@import 'tailwindcss';\n@source '../';")
      }
      return null
    }
  }
}

export default defineConfig({
  root: resolve(__dirname, 'src/web'),
  publicDir: resolve(__dirname, 'src/web/public'),
  base: '/',
  resolve: {
    alias: {
      '@renderer': resolve(__dirname, 'src/renderer/src')
    }
  },
  plugins: [tailwindRendererSourcePlugin(), react(), tailwindcss()],
  build: {
    outDir: resolve(__dirname, 'dist-web/public'),
    emptyOutDir: true
  }
})
