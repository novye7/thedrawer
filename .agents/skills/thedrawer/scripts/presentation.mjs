import {loadBatch,batchStatus} from './batches.mjs';

export function mergeGroup(presentation,works,group){
  const current=presentation?.mode==='gallery'?[]:(presentation?.groups||[]).map(item=>({...item,kind:item.kind||(presentation.mode==='iterations'?'iterations':'album')}));
  const index=current.findIndex(item=>item.id===group.id||(group.kind==='iterations'&&item.kind==='iterations'&&item.workIds[0]===group.workIds[0]));
  if(index>=0)current[index]={...group,id:current[index].id};else current.push(group);
  const groups=current.filter(item=>item.kind!=='single'||item.id===group.id||!group.workIds.includes(item.workIds[0]));
  return {mode:'mixed',groups};
}
export async function presentGroup(group,client){
  const board=await client('/api/board');
  return client('/api/presentation',mergeGroup(board.presentation,board.works,group));
}
export async function batchAlbum(file,client){
  const manifest=await loadBatch(file),status=await batchStatus(file,client),board=await client('/api/board');
  const visible=new Set(board.works.filter(work=>!work.trashedAt).map(work=>work.id));
  const workIds=status.items.filter(item=>item.status==='succeeded'&&item.workId&&visible.has(item.workId)).map(item=>item.workId);
  return {board,album:{id:manifest.id,title:manifest.title,kind:'album',workIds}};
}
export async function presentBatch(file,client){
  const {album}=await batchAlbum(file,client);
  if(!album.workIds.length)throw new Error('This batch has no visible completed images.');
  return presentGroup(album,client);
}
export function iterationGroup(workId,works){
  const map=new Map(works.filter(work=>!work.trashedAt).map(work=>[work.id,work]));
  let root=map.get(workId);if(!root)throw new Error('Select an existing visible image.');
  const visited=new Set();
  while(root.sourceId&&map.has(root.sourceId)){
    if(visited.has(root.id))throw new Error('Image lineage contains a cycle.');
    visited.add(root.id);root=map.get(root.sourceId);
  }
  const workIds=[],added=new Set();
  function walk(work){
    if(added.has(work.id))throw new Error('Image lineage contains a cycle.');
    added.add(work.id);workIds.push(work.id);
    const children=[...map.values()].filter(item=>item.sourceId===work.id).sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
    children.forEach(walk);
  }
  walk(root);
  return {id:root.id,title:root.name,workIds};
}
export async function presentIterations(workId,client){
  const board=await client('/api/board');
  return client('/api/presentation',mergeGroup(board.presentation,board.works,{...iterationGroup(workId,board.works),kind:'iterations'}));
}
