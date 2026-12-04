import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function runBuild() {
  // 1. Popup (HTML + React + public/ 資産コピー)
  await build({
    root: rootDir,
    base: './',
    plugins: [react()],
    publicDir: 'public',
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: {
        input: resolve(rootDir, 'popup.html')
      }
    }
  });

  // 2. Content Script (単一 IIFE、Shadow DOM 用 CSS は ?inline 注入)
  await build({
    root: rootDir,
    plugins: [react()],
    publicDir: false,
    define: {
      'process.env.NODE_ENV': '"production"'
    },
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      cssCodeSplit: false,
      lib: {
        entry: resolve(rootDir, 'src/content/main.tsx'),
        name: 'KancolleOverlayContent',
        formats: ['iife'],
        fileName: () => 'content.js'
      }
    }
  });

  // 3. Background Service Worker (単一 IIFE)
  await build({
    root: rootDir,
    publicDir: false,
    define: {
      'process.env.NODE_ENV': '"production"'
    },
    build: {
      outDir: 'dist',
      emptyOutDir: false,
      lib: {
        entry: resolve(rootDir, 'src/background/index.ts'),
        name: 'KancolleOverlayBg',
        formats: ['iife'],
        fileName: () => 'background.js'
      }
    }
  });
}

runBuild().catch((err) => {
  console.error(err);
  process.exit(1);
});
