import { createApp } from './app.mjs';
try { process.loadEnvFile('.env'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
const port = Number(process.env.PORT || 8787);
const baseUrl = process.env.CLIPROXY_BASE_URL || 'http://127.0.0.1:8317/v1';
const chatUrl = process.env.AGENT_BASE_URL || baseUrl;
const app = await createApp({
  baseUrl,
  agent: {
    baseUrl: chatUrl,
    apiKey: process.env.AGENT_API_KEY || (new URL(chatUrl).origin === new URL(baseUrl).origin ? process.env.CLIPROXY_API_KEY : ''),
    model: process.env.AGENT_MODEL || (process.env.CLIPROXY_API_KEY ? 'grok-4.7' : ''),
    vision: process.env.AGENT_VISION === '1',
    braveKey: process.env.BRAVE_SEARCH_API_KEY,
  },
  apiKey: process.env.CLIPROXY_API_KEY || '',
  model: process.env.IMAGE_MODEL || 'grok-imagine-image-2.0',
  imageFormat: process.env.IMAGE_API_FORMAT || 'xai',
  concurrency: Number(process.env.IMAGE_CONCURRENCY || 3),
  dataDir: process.env.DATA_DIR || './data',
  seed: true,
});
app.server.listen(port, '127.0.0.1', () => console.log(`thedrawer: http://127.0.0.1:${port}`));
app.server.on('error', error => { console.error(`Cannot start thedrawer: ${error.code}`); process.exit(1); });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { app.server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 2000).unref(); });
