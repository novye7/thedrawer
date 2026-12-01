#!/usr/bin/env node
// Run-skill driver for The Drawer. Three modes:
//
//   smoke  full end-to-end pass against a throwaway DATA_DIR + mock image
//          provider; never touches the private ./data or the proxy on 8317.
//   serve  same throwaway stack, kept up for UI poking and screenshots.
//   real   boots the production stack (real .env + ./data) exactly like
//          `npm start`, with live log echo and clean SIGTERM shutdown.
//          The driver itself performs ZERO mutations — generation and board
//          organization stay with the .agents/skills/thedrawer workbench.
//          It only manages a server it spawned; an instance it did not
//          start is reported and left alone.
//
// Usage, from the repo root:
//   node .agents/skills/run-thedrawer/driver.mjs smoke
//   node .agents/skills/run-thedrawer/driver.mjs serve [--port 8799]
//   node .agents/skills/run-thedrawer/driver.mjs real  [--port 8787]
import http from 'node:http';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';

const repoRoot = resolve(fileURLToPath(import.meta.url), '../../../..');
const command = process.argv[2] || 'smoke';
if (!['smoke', 'serve', 'real'].includes(command)) {
  console.error(`usage: driver.mjs [smoke|serve|real] [--port N]  (got: ${command})`);
  process.exit(2);
}
const portFlag = process.argv.includes('--port') ? Number(process.argv[process.argv.indexOf('--port') + 1]) : null;

const api = async (base, path, options = {}) => {
  const response = await fetch(base + path, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  return { status: response.status, bytes: options.raw ? Buffer.from(await response.arrayBuffer()) : await response.json(), headers: response.headers };
};
const probeHealth = async base => { try { const response = await fetch(`${base}/api/health`); return response.ok ? await response.json() : null; } catch { return null; } };

// --- real: production stack, read-only management --------------------------------
if (command === 'real') {
  const port = portFlag || 8787;
  const base = `http://127.0.0.1:${port}`;
  const existing = await probeHealth(base);
  if (existing) {
    const board = await api(base, '/api/board');
    console.log(`already running (not started by this driver, left untouched): ${base}`);
    console.log(`works: ${board.bytes.works.length}  configured: ${existing.configured}  model: ${existing.model}`);
    process.exit(0);
  }
  const log = [];
  const child = spawn(process.execPath, ['server/index.mjs'], { cwd: repoRoot }); // no env overrides: real .env + ./data
  child.stdout.on('data', chunk => { const text = chunk.toString(); log.push(text); process.stdout.write(text); });
  child.stderr.on('data', chunk => { const text = chunk.toString(); log.push(text); process.stderr.write(text); });
  let up = null;
  for (let i = 0; i < 100 && !up && child.exitCode === null; i++) { up = await probeHealth(base); if (!up) await new Promise(resolve => setTimeout(resolve, 100)); }
  if (!up) {
    console.error(`\nreal stack did not come up on ${base}:\n` + log.join(''));
    console.error('If EADDRINUSE: something else holds the port — lsof -nP -iTCP:' + port + ' -sTCP:LISTEN');
    process.exit(child.exitCode === null ? 1 : child.exitCode || 1);
  }
  const board = await api(base, '/api/board');
  console.log(`\nthedrawer (production stack): ${base}`);
  console.log(`works: ${board.bytes.works.length}  configured: ${up.configured}  model: ${up.model}`);
  console.log('read-only boot: generation/organization go through the workbench skill (.agents/skills/thedrawer).');
  console.log('Ctrl-C stops the server. Data and .env are never modified or deleted by this driver.\n');
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => {
    console.log('\nstopping…');
    child.kill('SIGTERM');
    setTimeout(() => child.kill('SIGKILL'), 2000).unref();
  });
  child.on('exit', code => process.exit(code ?? 0));
} else {
  // --- throwaway stack: temp DATA_DIR + mock cliproxy ---------------------------
  // --- fixtures: two recognizable SVG-rendered works so the board shows something ---
  const art = (background, shapes) => `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480">${background}${shapes}</svg>`;
  const generateFixture = await sharp(Buffer.from(art(
    '<rect width="640" height="480" fill="#f4ead8"/>',
    '<circle cx="200" cy="200" r="110" fill="#e2734a"/><rect x="330" y="120" width="180" height="180" fill="#3d5a5b"/><circle cx="420" cy="330" r="70" fill="#d9a441"/>',
  ))).png().toBuffer();
  const editFixture = await sharp(Buffer.from(art(
    '<rect width="640" height="480" fill="#22303a"/>',
    '<circle cx="420" cy="200" r="110" fill="#7fb7a4"/><rect x="120" y="120" width="180" height="180" fill="#c85a54"/><circle cx="200" cy="330" r="70" fill="#e0c060"/><rect x="8" y="8" width="624" height="464" fill="none" stroke="#e8e2d4" stroke-width="16"/>',
  ))).png().toBuffer();

  const providerCalls = [];
  const provider = http.createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString();
    providerCalls.push({ url: req.url, auth: req.headers.authorization, body });
    if (req.url.endsWith('/chat/completions')) {
      const { messages } = JSON.parse(body);
      const user = messages.filter(message => message.role === 'user');
      const last = user.at(-1).content;
      const sourceId = last.match(/Available reference: {"id":"([a-f0-9-]+)"/)?.[1];
      const ask = user.length === 1 && !sourceId;
      const args = ask ? { question: '选择一种测试构图。', choices: ['几何色块', '错位方框'] }
        : { name: '构图试样', prompt: '测试构图', ratio: '4:3', ...(sourceId ? { sourceId } : {}) };
      const tool = { id: randomUUID(), type: 'function', function: { name: ask ? 'ask_user' : 'draw_image', arguments: JSON.stringify(args) } };
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ choices: [{ message: { tool_calls: [tool] } }] }));
      return;
    }
    const edited = req.url.endsWith('/edits');
    const payload = { data: [{ b64_json: (edited ? editFixture : generateFixture).toString('base64'), revised_prompt: `mock ${edited ? 'edit' : 'generation'}` }], usage: { cost_in_usd_ticks: 420000, input_tokens: 10, output_tokens: 20, total_tokens: 30 } };
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(payload));
  });
  await new Promise(resolve => provider.listen(0, '127.0.0.1', resolve));
  const providerUrl = `http://127.0.0.1:${provider.address().port}/v1`;

  const freePort = () => new Promise((resolve_, reject) => {
    const probe = net.createServer();
    probe.listen(0, '127.0.0.1', () => { const port = probe.address().port; probe.close(() => resolve_(port)); });
    probe.on('error', reject);
  });
  const appPort = portFlag || await freePort();
  const appUrl = `http://127.0.0.1:${appPort}`;

  const dataDir = await mkdtemp(join(tmpdir(), 'thedrawer-smoke-'));
  const log = [];
  const app = spawn(process.execPath, ['server/index.mjs'], { cwd: repoRoot, env: {
    ...process.env, DATA_DIR: dataDir, PORT: String(appPort), CLIPROXY_BASE_URL: providerUrl, CLIPROXY_API_KEY: 'smoke-test-key',
    AGENT_BASE_URL: providerUrl, AGENT_API_KEY: 'smoke-test-key', AGENT_MODEL: 'studio-fixture', AGENT_VISION: '0',
    BRAVE_SEARCH_API_KEY: '', IMAGE_MODEL: 'grok-imagine-image-2.0',
  } });
  app.stdout.on('data', chunk => log.push(chunk.toString()));
  app.stderr.on('data', chunk => log.push(chunk.toString()));
  const stopApp = () => new Promise(resolve => {
    if (app.exitCode !== null) return resolve();
    app.on('exit', resolve); app.kill('SIGTERM');
    setTimeout(() => { app.kill('SIGKILL'); resolve(); }, 2000).unref();
  });
  const cleanup = async () => { await stopApp(); provider.close(); await rm(dataDir, { recursive: true, force: true }); };

  let failures = 0;
  const check = (label, ok, detail = '') => {
    if (command === 'smoke') console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${ok ? '' : `  <- ${detail}`}`);
    if (!ok) failures++;
  };

  // --- wait for the server to accept requests ---
  let up = false;
  for (let i = 0; i < 100 && !up; i++) {
    try { up = (await fetch(`${appUrl}/api/health`)).ok; } catch { /* not listening yet */ }
    if (!up) await new Promise(resolve => setTimeout(resolve, 100));
  }

  if (command === 'serve') {
    if (!up) { console.error('server did not come up:\n' + log.join('')); await cleanup(); process.exit(1); }
    const seed = (await api(appUrl, '/api/board')).bytes.works.length;
    const warm = randomUUID();
    await api(appUrl, '/api/jobs', { method: 'POST', body: JSON.stringify({ id: warm, prompt: 'serve-mode warm image: warm-toned abstract shapes', ratio: '4:3', name: '暖场图', intent: 'board preview', actor: 'agent' }) });
    for (let i = 0; i < 100; i++) { if ((await api(appUrl, `/api/jobs/${warm}`)).bytes.status !== 'running') break; await new Promise(resolve => setTimeout(resolve, 100)); }
    console.log(`\nthedrawer (throwaway data): ${appUrl}`);
    console.log(`board works: ${seed + 1} (seed welcome + 1 mock generation)`);
    console.log(`data dir: ${dataDir}  (deleted on exit)`);
    console.log('Ctrl-C stops the server and removes the temp data.\n');
    for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { console.log('\nstopping…'); await cleanup(); process.exit(0); });
  } else {
    if (!up) { console.error('server did not come up:\n' + log.join('')); await cleanup(); process.exit(1); }
    try {
      const health = await api(appUrl, '/api/health');
      check('GET /api/health -> configured provider', health.status === 200 && health.bytes.configured === true && health.bytes.model === 'grok-imagine-image-2.0', JSON.stringify(health));

      const home = await api(appUrl, '/', { raw: true });
      check('GET / serves built index.html', home.status === 200 && home.bytes.toString().includes('id="root"'), `status ${home.status}`);

      const board = await api(appUrl, '/api/board');
      check('board has the seeded welcome work', board.status === 200 && board.bytes.works.length >= 1, `works: ${board.bytes.works?.length}`);

      const id = randomUUID();
      const submitted = await api(appUrl, '/api/jobs', { method: 'POST', body: JSON.stringify({ id, prompt: 'smoke test: cream background with abstract shapes', ratio: '4:3', name: '烟囱测试', intent: 'driver smoke', actor: 'agent' }) });
      check('POST /api/jobs (generate) -> 202', submitted.status === 202 && submitted.bytes.status === 'running', JSON.stringify(submitted.bytes).slice(0, 200));
      let job;
      for (let i = 0; i < 100; i++) { job = (await api(appUrl, `/api/jobs/${id}`)).bytes; if (job.status !== 'running') break; await new Promise(resolve => setTimeout(resolve, 100)); }
      check('generation job succeeded', job?.status === 'succeeded' && job.work?.width === 640 && job.work?.height === 480, JSON.stringify(job).slice(0, 300));
      check('usage cost recorded', job?.work?.costUsd === 0.000042 && job?.work?.model === 'grok-imagine-image-2.0', `costUsd=${job?.work?.costUsd}`);

      const image = await api(appUrl, job.work.imageUrl, { raw: true });
      check('generated image bytes match the mock fixture', Buffer.compare(image.bytes, generateFixture) === 0, `${image.bytes.length} bytes`);
      check('thumbnail served as jpeg', (await api(appUrl, job.work.thumbnailUrl, { raw: true })).headers.get('content-type') === 'image/jpeg');

      const editId = randomUUID();
      await api(appUrl, '/api/jobs', { method: 'POST', body: JSON.stringify({ id: editId, mode: 'edit', sourceId: id, prompt: 'smoke test edit: night palette with border', ratio: '4:3', name: '烟囱测试 · 夜', actor: 'agent' }) });
      let editJob;
      for (let i = 0; i < 100; i++) { editJob = (await api(appUrl, `/api/jobs/${editId}`)).bytes; if (editJob.status !== 'running') break; await new Promise(resolve => setTimeout(resolve, 100)); }
      const editImage = await api(appUrl, editJob.work?.imageUrl || '', { raw: true });
      check('edit job succeeded against /images/edits', editJob.status === 'succeeded' && Buffer.compare(editImage.bytes, editFixture) === 0, editJob.status);

      const resubmit = await api(appUrl, '/api/jobs', { method: 'POST', body: JSON.stringify({ id, prompt: 'smoke test: cream background with abstract shapes', ratio: '4:3' }) });
      check('resubmitting the same job id is idempotent (200, provider still at 2 calls)', resubmit.status === 200 && providerCalls.length === 2, `status ${resubmit.status}, calls ${providerCalls.length}`);
      check('mock provider saw the key and real prompt', providerCalls[0].auth === 'Bearer smoke-test-key' && JSON.parse(providerCalls[0].body).prompt.includes('abstract shapes'));

      await api(appUrl, `/api/works/${id}/trash`, { method: 'POST', body: '{}' });
      check('trashed work hidden from /api/works', (await api(appUrl, '/api/works')).bytes.works.every(work => work.id !== id));
      check('trashed work listed under ?trash=1', (await api(appUrl, '/api/works?trash=1')).bytes.works.some(work => work.id === id));
      await api(appUrl, `/api/works/${id}/restore`, { method: 'POST', body: '{}' });
      check('restore returns it to the board', (await api(appUrl, '/api/works')).bytes.works.some(work => work.id === id));

      check('invalid ratio rejected with 400', (await api(appUrl, '/api/jobs', { method: 'POST', body: JSON.stringify({ id: randomUUID(), prompt: 'x', ratio: '16:9' }) })).status === 400);
    } catch (error) {
      failures++;
      console.error(`FAIL  unexpected error: ${error?.stack || error}`);
    }
    if (failures) {
      console.error(`\n${failures} check(s) failed. Server log:\n` + log.join(''));
      console.error(`kept data dir for inspection: ${dataDir}`);
      await stopApp(); provider.close(); process.exit(1);
    }
    console.log(`\nOK: ${appUrl} passed the full smoke pass (${providerCalls.length} provider calls).`);
    await cleanup();
  }
}
