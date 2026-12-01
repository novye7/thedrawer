import { publicDemo } from './build-mode';

export type Work = {
  id: string; prompt: string | null; ratio: string; name: string; model: string | null;
  imageUrl: string; thumbnailUrl: string; width: number; height: number;
  elapsedSeconds: number | null; createdAt: string; trashedAt: string | null;
  favoriteAt?: string | null; tuckedAt?: string | null;
  actor?: 'user' | 'agent'; mode?: string; sourceId?: string | null; intent?: string;
  importedAt?: string; origin?: {kind:'file'|'url';path?:string;url?:string;pageUrl?:string;note?:string};
  reviewStatus?: 'unreviewed' | 'approved' | 'revise'; reviewNote?: string; costUsd?: number | null;
};
export type Job = { id: string; prompt: string; ratio: string; model: string; createdAt: string; status: 'running' | 'succeeded' | 'failed'; error?: string; work?: Work; actor?: string; name?: string; mode?: 'generate' | 'edit'; usage?: {cost_in_usd_ticks?: number} };
export type Brief = {id: string; intent: string; sourceId: string | null; status: 'pending' | 'running' | 'completed' | 'attention'; createdAt: string; workId?: string};
export type Presentation = {mode:'gallery'|'albums'|'iterations'|'mixed';groups:{id:string;title:string;workIds:string[];kind?:'single'|'album'|'iterations'}[];updatedAt:string|null};
export type Board = {works: Work[]; jobs: Job[]; briefs: Brief[]; presentation:Presentation;selectedWorkId: string | null; configured: boolean; model: string; activeJobId: string | null; runningJobIds?: string[]; concurrency?: number};
export type BatchRequest = {name: string; intent?: string; prompt: string; ratio: string};
export type BatchSubmit = {title: string; intent?: string; requests: BatchRequest[]};
export type BatchSubmitResponse = {batchId: string; count: number; title: string};
export type BatchRun = {batchId: string; status: 'running' | 'waiting' | 'completed' | 'attention';
  items: {jobId: string; status: string; workId: string | null; costUsd: number | null; error: string | null}[];
  knownCostUsd: number; unknownCostCount: number; error: string | null};
export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (publicDemo) return (await import('./demo/session')).demoRequest(path, options) as T;
  const response = await fetch(path, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers }, signal: AbortSignal.timeout(15000) });
  let body;
  try { body = await response.json(); } catch { throw new Error('本地应用服务未响应，请确认应用已启动。'); }
  if (!response.ok) throw new ApiError(body.error || '请求失败，请稍后重试。', response.status);
  return body as T;
}
