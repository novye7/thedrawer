import type {Work} from './api';

// A visit uses one shuffled deck so going back retraces it and polling cannot reshuffle it.
export function randomWorkIds(works:Work[],random=Math.random):string[]{
  const ids=[...new Set(works.filter(work=>!work.trashedAt&&!work.tuckedAt).map(work=>work.id))];
  for(let i=ids.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [ids[i],ids[j]]=[ids[j],ids[i]];
  }
  return ids;
}
