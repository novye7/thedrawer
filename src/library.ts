import type {Work} from './api';

// Imported originals always remain discoverable here, even when organized elsewhere.
export function libraryWorks(works:Work[]):Work[]{
  return works.filter(work=>work.mode==='import'&&!work.trashedAt&&!work.tuckedAt);
}

export function unclassifiedWorks(works:Work[],covered:Set<string>,savedIds:string[]=[]):Work[]{
  const visible=works.filter(work=>work.mode!=='import'&&!work.trashedAt&&!work.tuckedAt);
  const map=new Map(visible.map(work=>[work.id,work]));
  const saved=new Set(savedIds);
  return [...savedIds.flatMap(id=>map.has(id)?[map.get(id)!]:[]),...visible.filter(work=>!covered.has(work.id)&&!saved.has(work.id))];
}
