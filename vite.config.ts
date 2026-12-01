import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import { defineConfig, loadEnv, normalizePath } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const dataDir = normalizePath(resolve(process.env.DATA_DIR || env.DATA_DIR || 'data'));
  return {
    publicDir: mode === 'demo' ? false : 'public',
    plugins: [react(), ...(mode === 'demo' ? [{
      name: 'demo-public-assets',
      transformIndexHtml() {
        return [
          { tag: 'meta', attrs: { property: 'og:title', content: 'The Drawer · 绘图室' } },
          { tag: 'meta', attrs: { property: 'og:description', content: '和绘图 Agent 一起做一张蓝晒，选构图、改参考图、翻画册。' } },
          { tag: 'meta', attrs: { property: 'og:image', content: 'https://thedrawer.iiiwonder.me/studio.webp' } },
          { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
        ];
      },
      async generateBundle() {
        for (const fileName of ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'fonts/OFL.txt']) {
          this.emitFile({ type: 'asset', fileName, source: await readFile(resolve('public', fileName)) });
        }
        this.emitFile({ type: 'asset', fileName: 'studio.webp', source: await readFile(resolve('docs/images/studio.webp')) });
      },
    } satisfies import('vite').Plugin] : [])],
    server: {
      host: '127.0.0.1',
      port: 5174,
      strictPort: true,
      proxy: { '/api': `http://127.0.0.1:${env.PORT || '8787'}` },
      fs: {
        // Vite replaces the default deny list when extra private paths are configured.
        deny: ['.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**', '**/data/**', '**/.scratchpad/**', `${dataDir}/**`],
      },
    },
  };
});
