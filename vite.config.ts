import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

const root = resolve(__dirname, 'src/web');

const pages: Record<string, string> = {
  player: resolve(root, 'index.html'),
  console: resolve(root, 'console.html'),
  present: resolve(root, 'present.html'),
  filters: resolve(root, 'filters.html'),
  segment: resolve(root, 'segment.html'),
  camera: resolve(root, 'camera.html'),
};

// VITE_ONLY=filters,console builds just those pages (handy while developing).
const only = process.env.VITE_ONLY?.split(',');
const input = only ? Object.fromEntries(Object.entries(pages).filter(([k]) => only.includes(k))) : pages;

export default defineConfig({
  root,
  plugins: [react()],
  build: {
    outDir: resolve(__dirname, 'dist-web'),
    emptyOutDir: !only,
    rollupOptions: { input },
  },
});
