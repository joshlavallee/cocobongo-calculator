import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Relative base, so the build works at any path (GitHub Pages included).
export default defineConfig({
  base: './',
  // Loaded only when someone adds a screenshot; preparing it late would reload the page mid-upload.
  optimizeDeps: { include: ['tesseract.js'] },
  plugins: [react()],
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})
