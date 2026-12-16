import { defineConfig } from 'vite';

export default defineConfig({
  // Relative base so the build works from any sub-path (CrazyGames serves from a CDN folder).
  base: './',
  server: { host: true, port: 5173 },
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // Keep three.js in its own long-cacheable chunk.
        manualChunks: (id: string) => (id.includes('node_modules/three') ? 'three' : undefined),
      },
    },
  },
});
