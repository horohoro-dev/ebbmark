import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { mockBackendPlugin } from './vite-mock-backend.ts'

// dev:web（--mode web）のときだけ、samples/ を読む模擬バックエンドを Vite に組み込む。
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'web' ? [mockBackendPlugin()] : [])],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**'] },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_'],
  build: {
    target: 'safari16',
    sourcemap: false,
  },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
  },
}))
