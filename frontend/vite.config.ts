import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vite'
import vitePluginCesium from 'vite-plugin-cesium'

const cesium = vitePluginCesium as unknown as (options?: object) => Plugin

export default defineConfig({
  plugins: [react(), cesium(), tailwindcss()],
  server: {
    port: 5173,
  },
})
