export const RATIOS = ['1:1', '4:3', '3:4'] as const;
export const MAX_PROMPT = 1200;
export const MAX_NAME = 100;
export const MAX_REQUESTS = 50;

export type DraftRequest = { name: string; prompt: string; ratio: string; intent?: string };
export type Draft = { title: string; intent?: string; requests: DraftRequest[] };
export type ParseResult = { ok: true; draft: Draft; warnings: string[] } | { ok: false; error: string };

function tryParse(text: string): unknown {
  if (!text.trim()) return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
}

// Find the first balanced {...} / [...] so a JSON object buried in prose still parses.
function firstBalanced(text: string): unknown {
  const starts = ['{', '['].map(char => text.indexOf(char)).filter(index => index >= 0);
  if (!starts.length) return undefined;
  const start = Math.min(...starts);
  const open = text[start], close = open === '{' ? '}' : ']';
  let depth = 0, inString = false, escaped = false;
  for (let i = start; i < text.length; i++) {
    const char = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === open) depth++;
    else if (char === close) { depth--; if (depth === 0) return tryParse(text.slice(start, i + 1)); }
  }
  return undefined;
}

export function extractJson(text: string): unknown {
  if (typeof text !== 'string' || !text.trim()) return null;
  // Prefer an explicit fenced code block, then the whole string, then the first balanced value.
  for (const match of text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    const parsed = tryParse(match[1]);
    if (parsed !== undefined) return parsed;
  }
  const whole = tryParse(text.trim());
  if (whole !== undefined) return whole;
  const balanced = firstBalanced(text);
  return balanced === undefined ? null : balanced;
}

export function parseDraft(text: string): ParseResult {
  const raw = extractJson(text);
  if (raw === null || typeof raw !== 'object') return { ok: false, error: '没有找到 JSON。请把 ChatGPT 给出的 JSON 贴进来。' };
  if (Array.isArray(raw)) return { ok: false, error: '缺少图册名 title。请让 ChatGPT 输出带 title 的完整对象。' };
  const record = raw as Record<string, unknown>;
  const title = typeof record.title === 'string' ? record.title.trim() : '';
  if (!title) return { ok: false, error: '缺少图册名 title。' };
  if (title.length > 100) return { ok: false, error: `图册名太长（${title.length}/100）。` };
  const requests = record.requests;
  if (!Array.isArray(requests) || !requests.length) return { ok: false, error: 'requests 必须是非空数组。' };
  if (requests.length > MAX_REQUESTS) return { ok: false, error: `一次最多 ${MAX_REQUESTS} 张，当前 ${requests.length} 张。` };
  const warnings: string[] = [], out: DraftRequest[] = [];
  for (let index = 0; index < requests.length; index++) {
    const item = requests[index], label = `第 ${index + 1} 条`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) return { ok: false, error: `${label}不是对象。` };
    const source = item as Record<string, unknown>;
    const prompt = typeof source.prompt === 'string' ? source.prompt.trim() : '';
    if (!prompt) return { ok: false, error: `${label}缺少 prompt。` };
    if (prompt.length > MAX_PROMPT) return { ok: false, error: `${label}的 prompt 太长（${prompt.length}/${MAX_PROMPT}）。` };
    const ratio = typeof source.ratio === 'string' && source.ratio.trim() ? source.ratio.trim() : '4:3';
    if (!(RATIOS as readonly string[]).includes(ratio)) return { ok: false, error: `${label}的 ratio「${ratio}」无效，只能是 1:1、4:3、3:4。` };
    let name = typeof source.name === 'string' ? source.name.trim() : '';
    if (!name) { name = prompt.slice(0, 12); warnings.push(`${label}没有标题，已用「${name}」代替。`); }
    if (name.length > MAX_NAME) name = name.slice(0, MAX_NAME);
    const request: DraftRequest = { name, prompt, ratio };
    if (typeof source.intent === 'string' && source.intent) request.intent = source.intent;
    out.push(request);
  }
  const draft: Draft = { title, requests: out };
  if (typeof record.intent === 'string' && record.intent) draft.intent = record.intent;
  return { ok: true, draft, warnings };
}
