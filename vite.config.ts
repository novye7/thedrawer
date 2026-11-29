import { resolve } from 'node:path';
import { defineConfig, loadEnv, normalizePath } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const dataDir = normalizePath(resolve(process.env.DATA_DIR || env.DATA_DIR || 'data'));
  return {
    plugins: [react()],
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
