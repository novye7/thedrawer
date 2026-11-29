import { createApp } from './app.mjs';
try { process.loadEnvFile('.env'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const port = Number(process.env.PORT || 8787);
const app = await createApp({
  baseUrl: process.env.CLIPROXY_BASE_URL || 'http://127.0.0.1:8317/v1',
  apiKey: process.env.CLIPROXY_API_KEY || '',
  model: process.env.IMAGE_MODEL || 'grok-imagine-image-2.0',
  concurrency: Number(process.env.IMAGE_CONCURRENCY || 3),
  dataDir: process.env.DATA_DIR || './data',
  seed: true,
});
app.server.listen(port, '127.0.0.1', () => console.log(`thedrawer: http://127.0.0.1:${port}`));
app.server.on('error', error => { console.error(`Cannot start thedrawer: ${error.code}`); process.exit(1); });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { app.server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); });
