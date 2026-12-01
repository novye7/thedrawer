import { ApiError, type Board, type Work } from '../api';
import type { Conversation, Turn } from '../studio-types';
import portrait from './fern-print.webp';
import landscape from './fern-landscape.webp';

const seed = '00000000-0000-4000-8000-000000000001';
const variant = '00000000-0000-4000-8000-000000000002';
const createdAt = '2026-12-01T06:50:00Z';
function print(id: string, name: string, url: string, width: number, height: number, sourceId: string | null): Work {
  return { id, name, imageUrl: url, thumbnailUrl: url, width, height, sourceId, mode: sourceId ? 'edit' : 'generate',
    ratio: width > height ? '4:3' : '3:4', prompt: width > height ? '保留钴蓝纸纹，让蕨叶沿右侧舒展，左半幅留白。' : '用蓝晒的工艺质感表现一枝蕨叶，竖幅，保留叶片边缘的透光细节。',
    model: 'grok-imagine-image-2.0', elapsedSeconds: null, createdAt, trashedAt: null };
}
const prints = [print(seed, '蕨影 · 竖幅', portrait, 864, 1152, null), print(variant, '蕨影 · 横幅', landscape, 1152, 864, seed)];
type Session = { chats: Record<string, Conversation>; prefs: Record<string, Pick<Work, 'favoriteAt' | 'tuckedAt'>>; selection: string | null };
const storageKey = 'drawer-demo-session-1';
let session: Session = { chats: {}, prefs: {}, selection: null };
try { const raw = sessionStorage.getItem(storageKey); if (raw) session = JSON.parse(raw); } catch { /* Private browsing. */ }
function save() { try { sessionStorage.setItem(storageKey, JSON.stringify(session)); } catch { /* Keep the live session. */ } }
const portraitChoice = '做成竖幅海报';
const landscapeChoice = '改成横幅，左侧留白';
const studyChoice = '看看蓝晒的参考资料';
function answer(turn: Turn) {
  if (turn.text === studyChoice) {
    Object.assign(turn, { phase: 'done', reply: '蓝晒会让被叶片遮住的部分留白。试试保留叶尖透光的边缘，让轮廓从普鲁士蓝里浮出来。',
      sources: [{title:'Cyanotype · 工艺与历史', url:'https://en.wikipedia.org/wiki/Cyanotype'}], choices: [portraitChoice, landscapeChoice] });
  } else if (turn.text === portraitChoice || turn.text === landscapeChoice) {
    const wide = turn.text === landscapeChoice;
    Object.assign(turn, { phase: 'image', reply: wide ? '把叶片移到右侧，左边留给蓝色纸纹。' : '先用竖幅收住整枝蕨叶，细小的叶片也能看清。',
      work: wide ? prints[1] : prints[0], choices: [wide ? portraitChoice : landscapeChoice, studyChoice] });
  } else {
    Object.assign(turn, { phase: 'question', reply: '同一枝蕨，可以做成一张标本海报，也可以让它沿着横幅舒展。想先看哪种构图？', choices: [portraitChoice, landscapeChoice] });
  }
}
export function demoRequest(path: string, options: RequestInit): unknown {
  const works = prints.map(work => ({ ...work, ...session.prefs[work.id] }));
  const body = options.body ? JSON.parse(String(options.body)) : {};
  if (path === '/api/works') return { works };
  if (path === '/api/agent') return { model: '互动演示', imageModel: '预置作品', imageConfigured: false, search: '示例资料',
    conversations: Object.values(session.chats).sort((a,b) => b.updatedAt.localeCompare(a.updatedAt)).map(({id,title,updatedAt}) => ({id,title,updatedAt})) };
  if (path === '/api/board') return { works, briefs: [], jobs: [], configured: false, model: '', selectedWorkId: session.selection, activeJobId: null,
    presentation: { mode: 'mixed', groups: [{ id: 'fern', title: '蕨影', kind: 'iterations', workIds: [seed,variant] }], updatedAt: createdAt } } satisfies Board;
  if (path === '/api/selection') { session.selection = body.workId; save(); return {workId: session.selection}; }
  const pref = path.match(/^\/api\/works\/([^/]+)\/preferences$/);
  if (pref && works.some(w => w.id === pref[1])) {
    const changes = session.prefs[pref[1]] ||= {};
    if ('favorite' in body) changes.favoriteAt = body.favorite ? new Date().toISOString() : null;
    if ('tucked' in body) changes.tuckedAt = body.tucked ? new Date().toISOString() : null;
    save(); return { ...works.find(w => w.id === pref[1]), ...changes };
  }
  const chat = path.match(/^\/api\/agent\/conversations\/([a-f0-9-]+)(\/turns)?$/);
  if (chat) {
    const id = chat[1];
    if (chat[2] && options.method === 'POST') {
      const now = new Date().toISOString();
      const thread = session.chats[id] ||= { id, title: body.text, updatedAt: now, turns: [] };
      if (!thread.turns.some(t => t.id === body.id)) {
        const turn: Turn = { ...body, phase: 'done', sources: [] };
        answer(turn); thread.turns.push(turn); thread.updatedAt = now; save();
      }
    }
    if (session.chats[id]) return structuredClone(session.chats[id]);
  }
  throw new ApiError('这项操作仅在本地绘图室开放。', 404);
}
