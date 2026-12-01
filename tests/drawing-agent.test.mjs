import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { createApp } from '../server/app.mjs';
import { searchReferences } from '../server/agent-tools.mjs';

const call = (name, args) => ({ tool_calls: [{ id: randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(args) } }] });
const drawing = { name: '蕨叶', prompt: '蓝晒蕨叶', ratio: '3:4' };
async function setup(t, decide, overrides = {}) {
  const dir = overrides.dataDir || await mkdtemp(join(tmpdir(), 'drawer-studio-'));
  const requests = { chat: [], images: [], search: [] };
  const app = await createApp({ dataDir: dir, seed: true, baseUrl: 'http://image.invalid/v1', apiKey: 'private-image', model: 'image',
    agent: { model: 'chat', baseUrl: 'http://chat.invalid/v1', apiKey: 'private-chat', vision: true },
    fetchImpl: async (url, opts) => {
      if (String(url).endsWith('/chat/completions')) {
        assert.equal(opts.headers.Authorization, 'Bearer private-chat');
        const payload = JSON.parse(opts.body); requests.chat.push(payload);
        const message = await decide(payload, requests.chat.length);
        return message instanceof Response ? message : Response.json({ choices: [{ message }] });
      }
      if (String(url).includes('wikipedia.org')) {
        assert.equal(opts.headers.Authorization, undefined);
        requests.search.push(String(url));
        return Response.json({ query: { search: [{ title: 'Cyanotype', pageid: 123, snippet: 'A <b>blue</b> print.' }] } });
      }
      assert.equal(opts.headers.Authorization, 'Bearer private-image');
      requests.images.push({ url, payload: JSON.parse(opts.body) });
      return Response.json({ data: [{ b64_json: (await readFile('public/welcome-laptop.jpg')).toString('base64') }] });
    }, ...overrides });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    app.server.closeAllConnections(); await new Promise(resolve => app.server.close(resolve));
    if (!overrides.dataDir) await rm(dir, { recursive: true, force: true });
  });
  const url = 'http://127.0.0.1:' + app.server.address().port + '/api/agent';
  const request = async (path, body) => {
    const response = await fetch(url + path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  };
  async function until(id, phase) {
    for (let i = 0; i < 200; i++) {
      const { data } = await request('/conversations/' + id);
      const turn = data.turns?.at(-1);
      if (turn?.phase === phase) return turn;
      if (turn?.phase === 'error') assert.fail(turn.error);
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.fail('Did not reach ' + phase);
  }
  return { request, requests, dir, until };
}

test('agent searches, waits for the user, draws once, edits a reference and restores history', async t => {
  const studio = await setup(t, (payload, n) => {
    if (n === 1) return call('search_web', { query: 'Cyanotype' });
    if (n === 2) {
      assert.deepEqual(payload.messages.at(-1).role, 'tool');
      assert.match(payload.messages.at(-1).content, /A blue print/);
      return call('ask_user', { question: '画哪种植物？', choices: ['银杏', '蕨叶'] });
    }
    if (n === 3) { assert.match(JSON.stringify(payload.messages), /画哪种植物/); return call('draw_image', drawing); }
    assert.match(payload.messages.at(-1).content[1].image_url.url, /^data:image\/jpeg;base64,/);
    return call('draw_image', { ...drawing, name: '横向蕨叶', ratio: '4:3' });
  });
  const id = randomUUID(), route = '/conversations/' + id + '/turns';
  const first = { id: randomUUID(), text: '先查蓝晒法，再问我选什么植物。' };
  assert.equal((await studio.request(route, first)).status, 202);
  const question = await studio.until(id, 'question');
  assert.deepEqual(question.choices, ['银杏', '蕨叶']); assert.equal(question.sources[0].url, 'https://en.wikipedia.org/?curid=123');
  assert.equal(studio.requests.images.length, 0);
  const next = { id: randomUUID(), text: '蕨叶' };
  await studio.request(route, next);
  const created = await studio.until(id, 'image');
  assert.equal(created.work.sourceId, null);
  assert.equal((await studio.request(route, next)).status, 202);
  assert.equal((await studio.request(route, { ...next, text: '另一张' })).status, 409);
  assert.equal(studio.requests.images.length, 1);
  await studio.request(route, { id: randomUUID(), referenceId: created.work.id, text: '改成横版。' });
  const edited = await studio.until(id, 'image');
  assert.equal(edited.work.sourceId, created.work.id);
  assert.match(studio.requests.images[1].url, /images\/edits$/);
  const archive = JSON.parse(await readFile(join(studio.dir, 'prompts', created.work.id, 'request.json')));
  assert.equal(archive.actor, 'agent'); assert.equal(archive.intent, first.text + '\n蕨叶');
  const restored = await setup(t, () => assert.fail('restart must not contact the model'), { dataDir: studio.dir });
  const history = await restored.request('/conversations/' + id);
  assert.equal(history.data.turns.length, 3); assert.equal(history.data.turns[2].work.id, edited.work.id);
  assert.equal((await restored.request('')).data.conversations[0].id, id);
  assert.doesNotMatch(JSON.stringify(history.data), /private-chat|private-image|base64/);
});

test('simultaneous turns are serialized and redelivery does not spend twice', async t => {
  let resume;
  const gate = new Promise(resolve => { resume = resolve; });
  const studio = await setup(t, async () => { await gate; return { content: '可以先构思主题。' }; });
  const id = randomUUID(), route = '/conversations/' + id + '/turns';
  const body = { id: randomUUID(), text: '想听建议。' };
  await studio.request(route, body);
  try {
    assert.equal((await studio.request(route, body)).status, 202);
    assert.equal((await studio.request(route, { ...body, id: randomUUID() })).status, 409);
    assert.equal((await studio.request(route, { ...body, referenceId: randomUUID() })).status, 409);
  } finally { resume(); }
  assert.equal((await studio.until(id, 'done')).reply, '可以先构思主题。');
  assert.equal(studio.requests.chat.length, 1);
  assert.equal(studio.requests.images.length, 0);
});

test('failed model calls, unsupported references and missing configuration are actionable', async t => {
  const studio = await setup(t, (_, n) => n === 1 ? new Response('private-chat', { status: 401 }) : call('draw_image', { ...drawing, sourceId: randomUUID() }));
  const id = randomUUID(), route = '/conversations/' + id + '/turns';
  await studio.request(route, { id: randomUUID(), text: '画一张植物图。' });
  assert.match((await studio.until(id, 'error')).error, /HTTP 401/);
  assert.doesNotMatch(JSON.stringify((await studio.request('/conversations/' + id)).data), /private-chat/);
  await studio.request(route, { id: randomUUID(), text: '改这张图。' });
  assert.match((await studio.until(id, 'error')).error, /参考图/);
  assert.equal(studio.requests.images.length, 0);
  const noModel = await setup(t, () => assert.fail(), { agent: {} });
  assert.equal((await noModel.request(route, { id: randomUUID(), text: '你好' })).status, 503);
  assert.equal((await noModel.request(route, { id: 'bad', text: '你好' })).status, 400);
});

test('restart surfaces interrupted work and preserves an unreadable archive', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'drawer-studio-recovery-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await setup(t, () => assert.fail(), { dataDir: dir });
  const id = randomUUID(), broken = randomUUID();
  const thread = { id, title: '中断', updatedAt: new Date().toISOString(), turns: [{ id: randomUUID(), text: '你好', phase: 'thinking', sources: [] }] };
  await writeFile(join(dir, 'conversations', id + '.json'), JSON.stringify(thread));
  await writeFile(join(dir, 'conversations', broken + '.json'), '{');
  const restored = await setup(t, () => assert.fail(), { dataDir: dir });
  assert.match((await restored.until(id, 'error')).error, /重启/);
  const rejected = await restored.request('/conversations/' + broken + '/turns', { id: randomUUID(), text: '开始' });
  assert.equal(rejected.status, 409);
  assert.equal(await readFile(join(dir, 'conversations', broken + '.json'), 'utf8'), '{');
});

test('Brave search returns usable links and keeps its key on the configured search service', async () => {
  const sources = await searchReferences('cyanotype', { braveKey: 'test-brave', fetchImpl: (url, opts) => {
    assert.equal(url.hostname, 'api.search.brave.com'); assert.equal(url.searchParams.get('q'), 'cyanotype');
    assert.equal(opts.headers['X-Subscription-Token'], 'test-brave'); assert.equal(opts.redirect, 'error');
    return Response.json({ web: { results: [{ title: 'Works', url: 'https://museum.example/works', description: 'Blue prints' }, { title: 'Invalid', url: 'javascript:void(0)' }] } });
  } });
  assert.equal(sources.length, 1); assert.equal(sources[0].title, 'Works');
});

test('a failed turn becomes visible only after the error is saved and the conversation can continue', async t => {
  const { createDrawingAgent } = await import('../server/drawing-agent.mjs');
  const storage = await mkdtemp(join(tmpdir(), 'drawer-publish-'));
  t.after(() => rm(storage, { recursive: true, force: true }));
  let saving, release;
  const started = new Promise(resolve => { saving = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  const studio = await createDrawingAgent({
    storage, config: { model: 'test', baseUrl: 'http://test.invalid' }, works: new Map(), jobs: new Map(),
    fetchImpl: async () => new Response('', { status: 401 }),
    atomicJson: async (_path, thread) => {
      if (thread.turns.at(-1).phase === 'error') { saving(); await gate; }
    },
  });
  const id = randomUUID();
  await studio.accept(id, { id: randomUUID(), text: '准备一张画' });
  await started;
  try { assert.equal(studio.get(id).turns.at(-1).phase, 'thinking'); }
  finally { release(); }
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(studio.get(id).turns.at(-1).phase, 'error');
  assert.equal((await studio.accept(id, { id: randomUUID(), text: '继续' })).turns.length, 2);
});
