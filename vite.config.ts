import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { basename } from 'node:path'

// Relative base, so the build works at any path (GitHub Pages included).
export default defineConfig({
  base: './',
  plugins: [react()],
  // Readable class names such as props_chip, so the themes in src/looks can restyle any part. File names are unique, so names are too.
  css: { modules: { generateScopedName: (name, file) => `${basename(file).split('.')[0]}_${name}` } },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
})
