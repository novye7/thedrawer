import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

function invalid(message) { throw Object.assign(new Error(message), { status: 400 }); }
function endpoint(value) {
  let url;
  try { url = new URL(value); } catch { invalid('请填写完整的 API 地址。'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!(url.protocol === 'https:' || (local && url.protocol === 'http:')) || url.username || url.password || url.search || url.hash) {
    invalid('远程 API 需要 HTTPS，本机服务也可以使用 HTTP。地址中请勿包含凭证或查询参数。');
  }
  return url.href.replace(/\/$/, '');
}

export async function providerSettings(storage, defaults, atomicJson) {
  const file = join(storage, 'providers.json');
  let overrides = {};
  try { overrides = JSON.parse(await readFile(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  function current(kind) {
    const saved = overrides[kind] || {};
    const original = defaults[kind];
    const baseUrl = saved.baseUrl ?? original.baseUrl;
    const useDefaultKey = baseUrl === original.baseUrl?.replace(/\/$/, '') || baseUrl === original.baseUrl;
    return { ...original, ...saved, apiKey: saved.apiKey ?? (useDefaultKey ? original.apiKey : '') };
  }
  function publicView() {
    const visible = kind => {
      const { apiKey, ...rest } = current(kind);
      return { ...rest, hasKey: Boolean(apiKey) };
    };
    return { chat: visible('chat'), image: visible('image') };
  }
  let queue = Promise.resolve();
  function update(input) {
    const operation = queue.then(async () => {
      const next = {};
      for (const kind of ['chat', 'image']) {
        const item = input?.[kind];
        if (!item || typeof item.model !== 'string' || item.model.length > 200 || (kind === 'image' && !item.model.trim())) invalid('请检查模型名称。');
        const baseUrl = endpoint(item.baseUrl);
        const saved = { baseUrl, model: item.model.trim() };
        if (kind === 'image') {
          if (!['xai', 'openai'].includes(item.format)) invalid('不支持此绘图接口格式。');
          saved.format = item.format;
        } else { saved.vision = item.vision === true; }
        if (Object.hasOwn(item, 'apiKey')) {
          if (typeof item.apiKey !== 'string' || item.apiKey.length > 4096 || /[\r\n]/.test(item.apiKey)) invalid('密钥格式无效。');
          saved.apiKey = item.apiKey.trim();
        } else if (baseUrl !== current(kind).baseUrl?.replace(/\/$/, '')) {
          saved.apiKey = '';
        } else if (overrides[kind]?.apiKey !== undefined) saved.apiKey = overrides[kind].apiKey;
        next[kind] = saved;
      }
      await atomicJson(file, next);
      overrides = next;
      return publicView();
    });
    queue = operation.catch(() => {});
    return operation;
  }
  return { current, publicView, update };
}
