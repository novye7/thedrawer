import { mkdir, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { archiveRequest, normalizeRequest } from '../.agents/skills/thedrawer/scripts/request-store.mjs';
import { AgentError, mission, modelAction, searchReferences } from './agent-tools.mjs';

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/;
const active = new Set(['thinking', 'searching', 'drawing']);
function bounded(value, limit) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
}

export async function createDrawingAgent({ storage, config, getConfig = () => config, works, jobs, submitJob, atomicJson, fetchImpl }) {
  const dir = join(storage, 'conversations');
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const threads = new Map();
  const busy = new Set();
  const unreadable = new Set();
  const save = async thread => {
    await atomicJson(join(dir, thread.id + '.json'), thread);
    // Publish a committed snapshot. The running turn keeps mutating its own copy.
    threads.set(thread.id, structuredClone(thread));
  };
  for (const file of await readdir(dir)) {
    if (!uuid.test(file.replace(/\.json$/, '')) || !file.endsWith('.json')) continue;
    let thread;
    try {
      thread = JSON.parse(await readFile(join(dir, file), 'utf8'));
      if (file !== thread.id + '.json' || !Array.isArray(thread.turns) || !thread.turns.length) throw new Error();
    } catch {
      unreadable.add(file.slice(0, -5));
      console.error('Skipped unreadable conversation ' + file);
      continue;
    }
    const last = thread.turns.at(-1);
    if (last && active.has(last.phase)) {
      if (last.jobId && jobs.has(last.jobId)) last.phase = 'image';
      else Object.assign(last, { phase: 'error', error: '服务重启中断了本轮创作。' });
      await save(thread);
    } else threads.set(thread.id, thread);
  }
  const visible = id => works.has(id) && !works.get(id).trashedAt;
  function view(turn) {
    if (turn.phase === 'drawing') return turn;
    const job = jobs.get(turn.jobId);
    if (job?.status === 'failed') return { ...turn, phase: 'error', error: job.error };
    if (job?.status === 'running') return { ...turn, phase: 'drawing' };
    if (job?.status === 'succeeded') {
      const work = works.get(job.id);
      if (!visible(job.id)) return { ...turn, phase: 'error', error: '这张作品已不在看板中。' };
      const { id, name, width, height, imageUrl, thumbnailUrl, sourceId } = work;
      return { ...turn, phase: 'image', work: { id, name, width, height, imageUrl, thumbnailUrl, sourceId } };
    }
    return turn;
  }
  const snapshot = thread => ({ ...thread, turns: thread.turns.map(view) });
  async function run(thread) {
    const config = getConfig();
    const turn = thread.turns.at(-1);
    const messages = [{ role: 'system', content: mission }];
    const allowed = new Set();
    let reference = null;
    for (const old of thread.turns.slice(-24)) {
      const previous = view(old);
      if (visible(old.referenceId)) { reference = old.referenceId; allowed.add(reference); }
      const refText = old.referenceId ? '\nSelected reference ID: ' + old.referenceId : '';
      messages.push({ role: 'user', content: old.text + refText });
      if (old === turn) break;
      if (previous.work) { reference = previous.work.id; allowed.add(reference); }
      messages.push({ role: 'assistant', content: JSON.stringify({
        reply: previous.reply, choices: previous.choices, work: previous.work && { id: previous.work.id, name: previous.work.name, prompt: works.get(previous.work.id)?.prompt },
        error: previous.error, sources: previous.sources,
      }) });
    }
    if (reference) {
      const work = works.get(reference);
      const info = 'Available reference: ' + JSON.stringify({ id: work.id, name: work.name, width: work.width, height: work.height, prompt: work.prompt });
      const last = messages.at(-1);
      const context = last.content + '\n' + info;
      if (config.vision) {
        const thumbnail = await readFile(join(storage, 'works', reference, 'thumbnail.jpg'));
        last.content = [{ type: 'text', text: context }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + thumbnail.toString('base64') } }];
      } else last.content = context;
    }
    for (let step = 0; step < 4; step++) {
      const { text, call, args } = await modelAction(config, messages, fetchImpl);
      if (text) { Object.assign(turn, { phase: 'done', reply: text }); break; }
      if (call.function.name === 'ask_user' && bounded(args.question, 1200)) {
        Object.assign(turn, { phase: 'question', reply: args.question.trim(), choices: Array.isArray(args.choices) ? [...new Set(args.choices.filter(v => bounded(v, 100)))].slice(0, 4) : [] });
        break;
      }
      if (call.function.name === 'search_web' && bounded(args.query, 240)) {
        if (step === 3) throw new AgentError('本轮已达到联网检索次数上限。');
        Object.assign(turn, { phase: 'searching', query: args.query });
        await save(thread);
        let result;
        try {
          result = await searchReferences(args.query, { braveKey: config.braveKey, fetchImpl });
          for (const item of result) if (!turn.sources.some(source => source.url === item.url)) turn.sources.push(item);
        } catch { result = { error: '联网检索失败，请说明这一限制。' }; turn.searchError = '联网检索失败'; }
        messages.push({ role: 'assistant', content: null, tool_calls: [call] }, { role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
        turn.phase = 'thinking';
        await save(thread);
        continue;
      }
      if (call.function.name === 'draw_image' && bounded(args.name, 100)) {
        const sourceId = args.sourceId || turn.referenceId;
        if (sourceId && (!allowed.has(sourceId) || !visible(sourceId))) throw new AgentError('请在输入框中选择要修改的参考图。');
        const prior = thread.turns.at(-2);
        const intent = prior?.phase === 'question' ? (prior.text + '\n' + turn.text).slice(0, 4000) : turn.text;
        let request;
        try {
          request = normalizeRequest({ id: randomUUID(), name: args.name.trim(), prompt: args.prompt, ratio: args.ratio, intent,
            ...(sourceId ? { sourceId } : {}) }, sourceId ? 'edit' : 'generate');
        } catch { throw new AgentError('绘图参数无效，请缩短描述或调整画幅。'); }
        await archiveRequest(request, storage);
        Object.assign(turn, { phase: 'drawing', name: request.name, jobId: request.id });
        // Record the job ID before submission. Recovery only looks it up.
        await save(thread);
        try { await submitJob(request); }
        catch (error) { throw new AgentError(error.status ? error.message : '绘图任务送达状态未知，请查看作品看板。'); }
        turn.phase = 'image';
        break;
      }
      throw new AgentError('模型请求的工具或参数无效。');
    }
    await save(thread);
  }

  return {
    list() {
      return [...threads.values()].map(({ id, title, updatedAt }) => ({ id, title, updatedAt })).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    get(id) {
      if (!threads.has(id)) throw new AgentError('找不到这个对话。', 404);
      return snapshot(threads.get(id));
    },
    async accept(id, input) {
      if (!uuid.test(id) || typeof input?.id !== 'string' || !uuid.test(input.id) || !bounded(input?.text, 4000)) throw new AgentError('请填写 1–4000 字的创作想法。', 400);
      const text = input.text.trim(), referenceId = input.referenceId ?? null;
      if (unreadable.has(id)) throw new AgentError('对话存档无法读取，请新建一个对话。', 409);
      const saved = threads.get(id);
      const previous = saved?.turns.find(turn => turn.id === input.id);
      if (previous) {
        if (previous.text !== text || previous.referenceId !== referenceId) throw new AgentError('消息编号已被其他内容使用。', 409);
        return snapshot(saved);
      }
      if (!getConfig().model) throw new AgentError('请先在「服务配置」选择对话模型。', 503);
      if (referenceId !== null && !visible(referenceId)) throw new AgentError('这张参考图已不可用，请重新选择。', 400);
      if (busy.has(id) || (saved && active.has(view(saved.turns.at(-1)).phase))) throw new AgentError('请等待上一轮创作完成。', 409);
      busy.add(id);
      const thread = structuredClone(saved || { id, title: text.slice(0, 32), turns: [] });
      thread.updatedAt = new Date().toISOString();
      thread.turns.push({ id: input.id, text, referenceId, phase: 'thinking', sources: [] });
      try { await save(thread); } catch (error) { busy.delete(id); throw error; }
      void run(thread).catch(async error => {
        Object.assign(thread.turns.at(-1), { phase: 'error', error: error instanceof AgentError ? error.message : '本轮创作失败，请检查服务连接和本地存储。' });
        await save(thread);
      }).catch(() => {
        thread.turns.at(-1).error = '本轮状态未能保存，请检查磁盘并在作品看板核对结果。';
        threads.set(id, structuredClone(thread));
        console.error('Could not persist agent turn');
      }).finally(() => busy.delete(id));
      return snapshot(threads.get(id));
    },
  };
}
