import { providerSettings } from './provider-settings.mjs';
import { imageRequest } from './image-request.mjs';
import http from 'node:http';
import { createDrawingAgent } from './drawing-agent.mjs';
import { AgentError } from './agent-tools.mjs';
import { readFile, writeFile, rename, mkdir, readdir, stat } from 'node:fs/promises';
import { resolve, join, extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import {validatePresentation} from './presentation.mjs';
import {buildPromptBrief} from './prompt-brief.mjs';
import {createBatch,runBatch} from '../.agents/skills/thedrawer/scripts/batches.mjs';
import {batchAlbum,presentGroup} from '../.agents/skills/thedrawer/scripts/presentation.mjs';
import {createClient} from '../.agents/skills/thedrawer/scripts/client.mjs';
import {createImporter,ImportError,MAX_IMPORT_BYTES} from './imports.mjs';

const uuidPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const ratios = ['1:1', '4:3', '3:4'];
const MAX_IMAGE = 30 * 1024 * 1024;
const MAX_RESPONSE = 45 * 1024 * 1024;
// Independent drawings may run at once up to this many; provider limits apply.
const DEFAULT_CONCURRENCY = 3;
class AppError extends Error { constructor(message, status = 500) { super(message); this.status = status; } }
async function atomicJson(path, value) { const temp = `${path}.${randomUUID()}.tmp`; await writeFile(temp, JSON.stringify(value, null, 2), { mode: 0o600 }); await rename(temp, path); }
async function limitedRead(response, limit) {
  if (Number(response.headers.get('content-length')) > limit) throw new AppError('返回的图片过大，请调整描述后重试。', 502);
  const chunks = []; let length = 0;
  for await (const chunk of response.body) { length += chunk.length; if (length > limit) throw new AppError('返回的数据过大，请稍后重试。', 502); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
async function readBody(req, limit = 32768) {
  const chunks = []; let length = 0;
  for await (const chunk of req) { length += chunk.length; if (length > limit) throw new AppError('请求过大。', 413); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw new AppError('请求格式不正确。', 400); }
}
function send(res, status, value) { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(value)); }
// Download name: local generation time as YYYY-MM-DD-HHmm; keep non-ASCII names via RFC 5987.
function downloadFilename(work) {
  const base = String(work.name || work.id).replace(/[\u0000-\u001f\u007f"\\/:*?<>|]+/g, '').trim() || work.id;
  const created = new Date(work.createdAt);
  const pad = value => String(value).padStart(2, '0');
  const time = Number.isNaN(created.getTime()) ? '' : `${created.getFullYear()}-${pad(created.getMonth() + 1)}-${pad(created.getDate())}-${pad(created.getHours())}${pad(created.getMinutes())}`;
  return `thedrawer-${base}-${time}.${work.format}`;
}
function attachmentHeader(filename) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
function providerError(status) {
  if ([401, 403].includes(status)) return '绘图服务鉴权失败，请检查本地 API key。';
  if (status === 429) return '绘图服务正忙或额度不足，请稍后再试。';
  if (status === 400 || status === 422) return '绘图服务未接受这次请求，请调整描述或画幅后重试。';
  return '绘图服务暂时不可用，请稍后再试。';
}

function pickUsage(usage) {
  if (!usage || typeof usage !== 'object') return null;
  return Object.fromEntries(['cost_in_usd_ticks','input_tokens','output_tokens','total_tokens'].filter(key => Number.isFinite(usage[key]) && usage[key] >= 0).map(key => [key,usage[key]]));
}
export async function createApp({ baseUrl, apiKey, model, imageFormat = 'xai', dataDir, seed = false, agent = {}, timeoutMs = 300000, concurrency = DEFAULT_CONCURRENCY, fetchImpl = fetch }) {
  const storage = resolve(dataDir), worksDir = join(storage, 'works'), jobsDir = join(storage, 'jobs'), briefsDir = join(storage, 'briefs'), draftsDir = join(storage, 'drafts');
  await mkdir(worksDir, { recursive: true, mode: 0o700 }); await mkdir(jobsDir, { recursive: true, mode: 0o700 });
  await mkdir(briefsDir, { recursive: true, mode: 0o700 }); await mkdir(draftsDir, { recursive: true, mode: 0o700 });
  const providers = await providerSettings(storage, {
    chat: { baseUrl: agent.baseUrl || baseUrl, model: agent.model || '', apiKey: agent.apiKey || '', vision: Boolean(agent.vision) },
    image: { baseUrl, apiKey, model, format: imageFormat },
  }, atomicJson);
  const chatConfig = () => ({ ...providers.current('chat'), braveKey: agent.braveKey });
  // Batches submitted from the browser: in-memory lifecycle, durable run.json on disk.
  const batches = new Map();
  const works = new Map(), jobs = new Map(), briefs = new Map();
  const preferenceWrites = new Map();
  for (const file of await readdir(briefsDir)) {
    if (!uuidPattern.test(file.replace(/\.json$/, ''))) continue;
    try { const brief = JSON.parse(await readFile(join(briefsDir, file), 'utf8')); briefs.set(brief.id, brief); } catch { console.error('Skipped unreadable brief'); }
  }
  for (const directory of await readdir(worksDir)) {
    if (!uuidPattern.test(directory)) continue;
    try { const work = JSON.parse(await readFile(join(worksDir, directory, 'metadata.json'), 'utf8')); works.set(work.id, work); } catch (error) { console.error(`Skipped unreadable work ${directory}: ${error.code || 'invalid metadata'}`); }
  }
  for (const file of await readdir(jobsDir)) {
    if (!uuidPattern.test(file.replace(/\.json$/, ''))) continue;
    try {
      const job = JSON.parse(await readFile(join(jobsDir, file), 'utf8'));
      if (job.status === 'running') {
        const completed = works.get(job.id);
        Object.assign(job, completed ? { status: 'succeeded', work: completed } : { status: 'failed', error: '应用重启中断了生成，请确认后重新生成。' });
        await atomicJson(join(jobsDir, file), job);
      }
      jobs.set(job.id, job);
    } catch (error) { console.error(`Skipped unreadable job: ${error.code || 'invalid metadata'}`); }
  }
  for (const job of jobs.values()) {
    const brief = briefs.get(job.briefId);
    if (brief && brief.jobId === job.id && job.status !== 'running') {
      Object.assign(brief, { status: job.status === 'succeeded' ? 'completed' : 'attention', workId: job.work?.id || null });
      await atomicJson(join(briefsDir, `${brief.id}.json`), brief);
    }
  }
  // Each running job is tracked alone, so a request still knows which siblings
  // are in flight; the importer only needs to know a job ID is already taken.
  const activeJobs = new Set();
  const importer=createImporter({worksDir,works,jobExists:id=>jobs.has(id)||activeJobs.has(id)});
  const selectionPath = join(storage, 'selection.json');
  let selectedWorkId = null;
  try { const saved = JSON.parse(await readFile(selectionPath, 'utf8')); if (works.has(saved.workId)) selectedWorkId = saved.workId; } catch { /* No selection yet. */ }
  const presentationPath=join(storage,'presentation.json');
  let presentation={mode:'gallery',groups:[],updatedAt:null};
  try{
    const saved=JSON.parse(await readFile(presentationPath,'utf8'));
    // Keep the saved layout even if one of its images was subsequently trashed.
    const validationWorks=new Map([...works].map(([id,work])=>[id,{...work,trashedAt:null}]));
    presentation={...validatePresentation(saved,validationWorks),updatedAt:saved.updatedAt||null};
  }catch(error){if(error.code!=='ENOENT')console.error('Presentation could not be loaded; showing all images.');}

  async function saveWork(raw, job, revisedPrompt = null) {
    if (!raw.length || raw.length > MAX_IMAGE) throw new AppError('图片数据不完整或过大，请重试。', 502);
    let info;
    try { info = await sharp(raw, { limitInputPixels: 40_000_000 }).metadata(); } catch { throw new AppError('绘图服务返回的图片无法读取，请重试。', 502); }
    if (!['jpeg', 'png', 'webp'].includes(info.format) || !info.width || !info.height) throw new AppError('绘图服务返回了不支持的图片格式。', 502);
    const format = info.format === 'jpeg' ? 'jpg' : info.format;
    const directory = join(worksDir, job.id); await mkdir(directory, { recursive: true, mode: 0o700 });
    const work = { id: job.id, prompt: job.prompt, ratio: job.ratio, name: job.name || job.prompt.replace(/[\n\r]/g, ' ').slice(0, 24), model: job.model || model,
      createdAt: job.createdAt, elapsedSeconds: Math.round((Date.now() - Date.parse(job.createdAt)) / 100) / 10,
      width: info.width, height: info.height, format, imageUrl: `/api/works/${job.id}/image`, thumbnailUrl: `/api/works/${job.id}/thumbnail`, revisedPrompt, trashedAt: null,
      mode: job.mode || 'generate', sourceId: job.sourceId || null, briefId: job.briefId || null, intent: job.intent || null, actor: job.actor || 'user', reviewStatus: 'unreviewed', reviewNote: '', usage: job.usage || null,
      costUsd: Number.isFinite(job.usage?.cost_in_usd_ticks) ? job.usage.cost_in_usd_ticks / 1e10 : null };
    await writeFile(join(directory, `image.${format}`), raw, { mode: 0o600 });
    await sharp(raw).resize({ width: 420, height: 420, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 }).toFile(join(directory, 'thumbnail.jpg'));
    await atomicJson(join(directory, 'metadata.json'), work); works.set(work.id, work); return work;
  }

  if (seed && !works.size) {
    // Import the genuine beta generation once; deleting it won't reimport it on restart.
    const seedId = '00000000-0000-4000-8000-000000000001';
    try {
      const meta = JSON.parse(await readFile('server/welcome.json', 'utf8'));
      const work = await saveWork(await readFile('public/welcome-laptop.jpg'), { id: seedId, prompt: meta.prompt, ratio: '1:1', name: '一个悠闲的午后', createdAt: '2026-10-02T15:21:12.000Z' });
      work.elapsedSeconds = meta.elapsedSeconds; work.model = meta.model;
      await atomicJson(join(worksDir, seedId, 'metadata.json'), work);
    } catch (error) { console.error(`Welcome image import skipped: ${error.code || 'invalid image'}`); }
  }

  async function generate(job, provider) {
    try {
      let reference;
      if (job.mode === 'edit') {
        const source = works.get(job.sourceId);
        const bytes = await readFile(join(worksDir, source.id, `image.${source.format}`));
        reference = { bytes, extension: source.format, mime: 'image/' + (source.format === 'jpg' ? 'jpeg' : source.format) };
      }
      const route = job.mode === 'edit' ? 'edits' : 'generations';
      const response = await fetchImpl(provider.baseUrl.replace(/\/$/, '') + '/images/' + route, {
        method: 'POST', ...imageRequest(provider, job, reference), redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        let detail = '';
        try { detail = (await limitedRead(response, 8192)).toString(); } catch { /* Fall back to a status-based message. */ }
        try { const failed = JSON.parse(detail); job.usage = pickUsage(failed.usage); } catch { /* Non-JSON errors carry no usage. */ }
        const message = /content[-_ ]moderated|content moderation|safety/i.test(detail)
          ? '这次图片未通过绘图服务的内容审核，请换一种描述再试。'
          : providerError(response.status);
        throw new AppError(message, 502);
      }
      let result;
      try { result = JSON.parse((await limitedRead(response, MAX_RESPONSE)).toString()); } catch (error) { if (error instanceof AppError) throw error; throw new AppError('绘图服务返回的数据无法读取。', 502); }
      job.usage = pickUsage(result.usage);
      const item = result.data?.[0]; let raw;
      if (item?.b64_json) raw = Buffer.from(item.b64_json, 'base64');
      else if (item?.url?.startsWith('data:image/')) raw = Buffer.from(item.url.split(',')[1] || '', 'base64');
      else if (item?.url) {
        let url; try { url = new URL(item.url); } catch { throw new AppError('绘图服务返回了无效图片地址。', 502); }
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new AppError('绘图服务返回了无效图片地址。', 502);
        // Provider-returned URLs are fetched without sending the local API credential.
        const imageResponse = await fetchImpl(url.href, { signal: AbortSignal.timeout(60000) });
        if (!imageResponse.ok) throw new AppError('图片下载失败，请重新生成。', 502);
        raw = await limitedRead(imageResponse, MAX_IMAGE);
      } else throw new AppError('服务没有返回图片，请调整描述后重试。', 502);
      const work = await saveWork(raw, job, item.revised_prompt || null);
      Object.assign(job, { status: 'succeeded', work, finishedAt: new Date().toISOString() });
    } catch (error) {
      const message = error instanceof AppError ? error.message : ['TimeoutError', 'AbortError'].includes(error.name) ? '等待图片超时，服务可能仍在处理；请稍后确认，再决定是否重试。' : '生成或保存失败，请确认绘图服务与本地磁盘可用后重试。';
      Object.assign(job, { status: 'failed', error: message, finishedAt: new Date().toISOString() });
    } finally {
      const brief = briefs.get(job.briefId);
      if (brief) {
        Object.assign(brief, {status: job.status === 'succeeded' ? 'completed' : 'attention', workId: job.work?.id || null, updatedAt: new Date().toISOString()});
      }
      try { await atomicJson(join(jobsDir, `${job.id}.json`), job); } catch { console.error('Could not persist job status; generated works remain in local storage.'); }
      if (brief) {
        try { await atomicJson(join(briefsDir, `${brief.id}.json`), brief); } catch { console.error('Could not persist brief status'); }
      }
      activeJobs.delete(job.id);
    }
  }

  // Browser batches drive the public API through this in-process client, the same path an agent takes.
  const internalClient = (path, body, method) => createClient(`http://127.0.0.1:${server.address().port}`)(path, body, method);
  const studio = await createDrawingAgent({ storage, getConfig: chatConfig, works, jobs, atomicJson, fetchImpl, submitJob: body => internalClient('/api/jobs', body) });
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const host = req.headers.host || '';
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)) throw new AppError('仅支持本机访问。', 403);
      if (req.headers.origin) {
        let origin; try { origin = new URL(req.headers.origin); } catch { throw new AppError('访问来源不受支持。', 403); }
        if (origin.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(origin.hostname) || ![String(server.address()?.port), '5174'].includes(origin.port)) throw new AppError('访问来源不受支持。', 403);
      }
      const url = new URL(req.url, `http://${host}`);
      const imageProvider = providers.current('image');
      const { model, apiKey } = imageProvider;
      if (url.pathname === '/api/settings' && req.method === 'GET') return send(res, 200, providers.publicView());
      if (url.pathname === '/api/settings' && req.method === 'PUT') {
        if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('请使用 JSON 请求。', 415);
        try { return send(res, 200, await providers.update(await readBody(req))); }
        catch (error) { if (error.status === 400) throw new AppError(error.message, 400); throw error; }
      }
      if (req.method === 'GET' && url.pathname === '/api/agent') return send(res, 200, {
        model: chatConfig().model || null, imageModel: model, imageConfigured: Boolean(apiKey),
        search: agent.braveKey ? 'Brave Search' : 'Wikipedia', conversations: studio.list(),
      });
      const conversation = url.pathname.match(/^\/api\/agent\/conversations\/([a-f0-9-]+)(\/turns)?$/);
      if (conversation && req.method === 'GET' && !conversation[2]) return send(res, 200, studio.get(conversation[1]));
      if (conversation && req.method === 'POST' && conversation[2]) {
        if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('请使用 JSON 请求。', 415);
        return send(res, 202, await studio.accept(conversation[1], await readBody(req)));
      }
      const allWorks = [...works.values()].sort((a,b) => b.createdAt.localeCompare(a.createdAt));
      const allJobs = [...jobs.values()].sort((a,b) => b.createdAt.localeCompare(a.createdAt));
      const allBriefs = [...briefs.values()].sort((a,b) => b.createdAt.localeCompare(a.createdAt));
      if (req.method === 'GET' && url.pathname === '/api/board') return send(res, 200, {works: allWorks, jobs: allJobs, briefs: allBriefs, presentation, selectedWorkId: works.get(selectedWorkId)?.trashedAt ? null : selectedWorkId, configured: Boolean(apiKey), model, activeJobId: allJobs.find(job => job.status === 'running')?.id || null, runningJobIds: allJobs.filter(job => job.status === 'running').map(job => job.id), concurrency});
      if(req.method==='POST'&&url.pathname==='/api/imports'){
        if(!req.headers['content-type']?.startsWith('application/json'))throw new AppError('请使用 JSON 请求。',415);
        const result=await importer.import(await readBody(req,Math.ceil(MAX_IMPORT_BYTES/3)*4+32768));
        return send(res,result.created?201:200,result);
      }
      if(req.method==='GET'&&url.pathname==='/api/presentation')return send(res,200,presentation);
      if(req.method==='POST'&&url.pathname==='/api/presentation'){
        if(!req.headers['content-type']?.startsWith('application/json'))throw new AppError('请使用 JSON 请求。',415);
        let next;try{next=validatePresentation(await readBody(req),works);}catch(error){if(error instanceof AppError)throw error;throw new AppError(error.message,400);}
        await atomicJson(presentationPath,next);presentation=next;return send(res,200,presentation);
      }
      if (req.method === 'POST' && url.pathname === '/api/selection') {
        if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('请使用 JSON 请求。',415);
        const body = await readBody(req);
        if (!body || (body.workId !== null && (typeof body.workId !== 'string' || !works.has(body.workId) || works.get(body.workId).trashedAt))) throw new AppError('请选择有效图片。',400);
        await atomicJson(selectionPath, {workId:body.workId}); selectedWorkId = body.workId; return send(res,200,{workId:selectedWorkId});
      }
      if (req.method === 'GET' && url.pathname === '/api/briefs') return send(res, 200, {briefs: allBriefs});
      if (req.method === 'POST' && url.pathname === '/api/briefs') {
        if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('请使用 JSON 请求。',415);
        const body = await readBody(req);
        if (!body || typeof body.intent !== 'string' || !body.intent.trim() || body.intent.length > 4000 || (body.sourceId && (!works.has(body.sourceId) || works.get(body.sourceId).trashedAt))) throw new AppError('请填写有效创作需求与参考作品。',400);
        const id = body.id || randomUUID();
        if (!uuidPattern.test(id)) throw new AppError('需求编号不正确。',400);
        if (briefs.has(id)) { const previous = briefs.get(id); if (previous.intent !== body.intent.trim() || previous.sourceId !== (body.sourceId || null)) throw new AppError('需求编号已用于其他需求。',409); return send(res,200,previous); }
        const brief = {id, intent: body.intent.trim(), sourceId: body.sourceId || null, status:'pending', createdAt:new Date().toISOString(), updatedAt:new Date().toISOString(), jobId:null, workId:null};
        await atomicJson(join(briefsDir, `${id}.json`), brief); briefs.set(id,brief); return send(res,201,brief);
      }
      const preferenceRoute = url.pathname.match(/^\/api\/works\/([a-f0-9-]+)\/preferences$/);
      if (preferenceRoute && req.method === 'PATCH') {
        if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('请使用 JSON 请求。',415);
        const id = preferenceRoute[1], body = await readBody(req);
        if (!body || typeof body !== 'object' || Array.isArray(body) || !Object.keys(body).length || Object.keys(body).some(key => !['favorite','tucked'].includes(key) || typeof body[key] !== 'boolean')) throw new AppError('请选择有效的喜欢或收起操作。',400);
        // Keep simultaneous favorite/tuck updates independent, including across browser tabs.
        const write = (preferenceWrites.get(id) || Promise.resolve()).catch(() => {}).then(async () => {
          const work = works.get(id); if (!work || work.trashedAt) throw new AppError('作品不存在。',404);
          const now = new Date().toISOString();
          const next = {...work, ...(body.favorite !== undefined ? {favoriteAt:body.favorite ? (work.favoriteAt || now) : null} : {}), ...(body.tucked !== undefined ? {tuckedAt:body.tucked ? (work.tuckedAt || now) : null} : {}), updatedAt:now};
          await atomicJson(join(worksDir,id,'metadata.json'),next); works.set(id,next); return next;
        });
        preferenceWrites.set(id,write);
        try { return send(res,200,await write); }
        finally { if (preferenceWrites.get(id) === write) preferenceWrites.delete(id); }
      }
      const detailRoute = url.pathname.match(/^\/api\/works\/([a-f0-9-]+)$/);
      if (detailRoute && req.method === 'GET') { const work = works.get(detailRoute[1]); if (!work) throw new AppError('作品不存在。',404); return send(res,200,work); }
      if (detailRoute && req.method === 'PATCH') {
        if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('请使用 JSON 请求。',415);
        const work = works.get(detailRoute[1]); if (!work) throw new AppError('作品不存在。',404);
        const body = await readBody(req);
        if (!body || (body.reviewStatus !== undefined && !['unreviewed','approved','revise'].includes(body.reviewStatus)) || (body.reviewNote !== undefined && (typeof body.reviewNote !== 'string' || body.reviewNote.length > 4000)) || (body.name !== undefined && (typeof body.name !== 'string' || !body.name.trim() || body.name.length > 100))) throw new AppError('评审信息不正确。',400);
        const next = {...work, ...(body.reviewStatus !== undefined ? {reviewStatus:body.reviewStatus} : {}), ...(body.reviewNote !== undefined ? {reviewNote:body.reviewNote} : {}), ...(body.name !== undefined ? {name:body.name.trim()} : {}), updatedAt:new Date().toISOString()};
        await atomicJson(join(worksDir,work.id,'metadata.json'),next); works.set(next.id,next); return send(res,200,next);
      }
      if (req.method === 'GET' && url.pathname === '/api/health') return send(res, 200, { configured: Boolean(apiKey), model, activeJobId: [...activeJobs][0] || null, activeJobCount: activeJobs.size, concurrency });
      if (req.method === 'GET' && url.pathname === '/api/prompt-brief') return send(res, 200, { prompt: buildPromptBrief(presentation.groups.map(group => group.title)) });
      if (req.method === 'POST' && url.pathname === '/api/batches') {
        if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('请使用 JSON 请求。', 415);
        const body = await readBody(req, 1024 * 1024);
        if (!body || typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 100 || !Array.isArray(body.requests) || !body.requests.length || body.requests.length > 50) throw new AppError('请提供图册名与 1–50 条提示词。', 400);
        if ([...batches.values()].some(batch => batch.status === 'running')) throw new AppError('已有一个批次正在生成，请等它完成。', 409);
        const id = body.id && uuidPattern.test(body.id) ? body.id : randomUUID();
        const title = body.title.trim();
        await atomicJson(join(draftsDir, `${id}.json`), { id, title, requests: body.requests, ...(typeof body.intent === 'string' && body.intent ? { intent: body.intent } : {}) });
        const created = await createBatch(join(draftsDir, `${id}.json`), { storage, actor: 'user' });
        batches.set(id, { status: 'running' });
        void (async () => {
          try {
            const state = await runBatch(created.manifestPath, internalClient, { storage, concurrency });
            if (state.status === 'completed') {
              // The same album title merges into the existing album instead of creating a twin.
              const { board, album } = await batchAlbum(created.manifestPath, internalClient);
              const existing = board.presentation.groups.find(group => group.id !== 'unclassified' && (group.kind || 'album') === 'album' && group.title === album.title);
              const workIds = existing ? [...existing.workIds, ...album.workIds.filter(workId => !existing.workIds.includes(workId))] : album.workIds;
              if (workIds.length) await presentGroup({ ...album, id: existing ? existing.id : album.id, workIds }, internalClient);
            }
            batches.set(id, { status: state.status });
          } catch (error) { batches.set(id, { status: 'attention', error: error.message }); }
        })();
        return send(res, 202, { batchId: id, count: created.count, title });
      }
      const batchRoute = url.pathname.match(/^\/api\/batches\/([a-f0-9-]+)$/);
      if (req.method === 'GET' && batchRoute) {
        const id = batchRoute[1]; let state = null;
        try { state = JSON.parse(await readFile(join(storage, 'batches', id, 'run.json'), 'utf8')); } catch (error) { if (error.code !== 'ENOENT') throw error; }
        const memory = batches.get(id);
        if (!state && !memory) throw new AppError('批次不存在。', 404);
        const base = state || { batchId: id, items: [], knownCostUsd: 0, unknownCostCount: 0, error: null };
        // The in-memory status only reaches completed after the album has been presented.
        return send(res, 200, memory ? { ...base, status: memory.status, error: memory.error || base.error } : base);
      }
      if (req.method === 'GET' && url.pathname === '/api/works') return send(res, 200, { works: [...works.values()].filter(work => url.searchParams.get('trash') === '1' ? Boolean(work.trashedAt) : !work.trashedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) });
      if (req.method === 'GET' && url.pathname === '/api/jobs') return send(res, 200, { jobs: [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 20) });
      const jobRoute = url.pathname.match(/^\/api\/jobs\/([a-f0-9-]+)$/);
      if (req.method === 'GET' && jobRoute) { const job = jobs.get(jobRoute[1]); if (!job) throw new AppError('生成任务不存在。', 404); return send(res, 200, job); }
      if (req.method === 'POST' && url.pathname === '/api/jobs') {
        if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('请使用 JSON 请求。', 415);
        const body = await readBody(req);
        if (!body || typeof body.prompt !== 'string' || !body.prompt.trim() || body.prompt.length > 1200 || !ratios.includes(body.ratio) || !uuidPattern.test(body.id || '')) throw new AppError('请填写 1–1200 字描述，并选择有效画幅。', 400);
        const mode = body.mode || 'generate';
        if (!['generate','edit'].includes(mode) || (mode === 'edit' && (!works.has(body.sourceId) || works.get(body.sourceId).trashedAt)) || (mode === 'generate' && body.sourceId) || (body.briefId && !briefs.has(body.briefId)) || (body.actor && !['user','agent'].includes(body.actor)) || (body.intent && (typeof body.intent !== 'string' || body.intent.length > 4000)) || (body.name && (typeof body.name !== 'string' || body.name.length > 100))) throw new AppError('创作参数不正确。',400);
        const linkedBrief = briefs.get(body.briefId);
        if (linkedBrief && linkedBrief.sourceId !== (body.sourceId || null)) throw new AppError('参考作品与需求不一致。',400);
        const previous = jobs.get(body.id);
        if (previous) { if (previous.prompt !== body.prompt.trim() || previous.ratio !== body.ratio || (previous.mode || 'generate') !== mode || (previous.sourceId || null) !== (body.sourceId || null) || (previous.briefId || null) !== (body.briefId || null)) throw new AppError('任务编号已用于其他描述。', 409); return send(res, 200, previous); }
        if(works.has(body.id)||importer.pending.has(body.id))throw new AppError('此编号已用于图片，请使用新 UUID。',409);
        if (!apiKey) throw new AppError('请先在「服务配置」填写绘图服务的密钥。', 503);
        if (linkedBrief && ['running','completed'].includes(linkedBrief.status)) throw new AppError('这个需求已经在处理或已完成。',409);
        if (activeJobs.size >= concurrency) throw new AppError(`已有 ${concurrency} 张图片正在生成，请等待完成。`, 409);
        const job = { mode, sourceId: mode === 'edit' ? body.sourceId : null, briefId: body.briefId || null, actor: body.actor || 'user', name: body.name || undefined, intent: body.intent || linkedBrief?.intent || null, id: body.id, prompt: body.prompt.trim(), ratio: body.ratio, model, status: 'running', createdAt: new Date().toISOString() };
        activeJobs.add(job.id);
        try { await atomicJson(join(jobsDir, `${job.id}.json`), job); } catch (error) { activeJobs.delete(job.id); throw error; }
        if (linkedBrief) {
          const next = {...linkedBrief, status:'running', jobId:job.id, updatedAt:new Date().toISOString()};
          try { await atomicJson(join(briefsDir, next.id + '.json'),next); briefs.set(next.id,next); } catch { activeJobs.delete(job.id); job.status = 'failed'; job.error = '需求记录保存失败，请重试。'; await atomicJson(join(jobsDir, job.id + '.json'),job); jobs.set(job.id,job); throw new AppError(job.error); }
        }
        jobs.set(job.id, job); send(res, 202, job); void generate(job, imageProvider); return;
      }
      const workRoute = url.pathname.match(/^\/api\/works\/([a-f0-9-]+)\/(image|thumbnail|trash|restore)$/);
      if (workRoute) {
        const work = works.get(workRoute[1]); if (!work) throw new AppError('作品不存在。', 404);
        const action = workRoute[2];
        if (req.method === 'POST' && ['trash', 'restore'].includes(action)) {
          if (!req.headers['content-type']?.startsWith('application/json')) throw new AppError('请使用 JSON 请求。', 415);
          const next = { ...work, trashedAt: action === 'trash' ? new Date().toISOString() : null };
          await atomicJson(join(worksDir, work.id, 'metadata.json'), next); works.set(next.id, next); return send(res, 200, next);
        }
        if (req.method === 'GET' && ['image', 'thumbnail'].includes(action)) {
          const thumbnail = action === 'thumbnail';
          const raw = await readFile(join(worksDir, work.id, thumbnail ? 'thumbnail.jpg' : `image.${work.format}`));
          res.writeHead(200, { 'Content-Type': thumbnail || work.format === 'jpg' ? 'image/jpeg' : `image/${work.format}`, 'Cache-Control': 'private, max-age=86400', ...(url.searchParams.has('download') ? { 'Content-Disposition': attachmentHeader(downloadFilename(work)) } : {}) }); res.end(raw); return;
        }
      }
      if (url.pathname.startsWith('/api/')) throw new AppError('接口不存在。', 404);
      if (req.method !== 'GET') throw new AppError('不支持这个请求。', 405);
      const dist = resolve('dist'); let path = resolve(dist, `.${decodeURIComponent(url.pathname)}`);
      if (!path.startsWith(dist + '/') && path !== dist) throw new AppError('文件不存在。', 404);
      try { if (!(await stat(path)).isFile()) path = join(dist, 'index.html'); } catch { if (extname(path)) throw new AppError('文件不存在。', 404); path = join(dist, 'index.html'); }
      let raw; try { raw = await readFile(path); } catch { throw new AppError('请先运行 npm run build，或使用 npm run dev。', 503); }
      const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.woff2': 'font/woff2', '.webp': 'image/webp' };
      res.writeHead(200, { 'Content-Type': types[extname(path)] || 'application/octet-stream', 'Cache-Control': extname(path) === '.html' ? 'no-store' : 'public, max-age=3600' }); res.end(raw);
    } catch (error) { const known=error instanceof AppError||error instanceof ImportError||error instanceof AgentError;if (!res.headersSent) send(res, known ? error.status : 500, { error: known ? error.message : '本地服务遇到问题，请稍后重试。' }); else res.end(); }
  });
  return { server, works, jobs };
}
