import {randomUUID} from 'node:crypto';

export function validatePresentation(value,works){
  if(!value||!['gallery','albums','iterations','mixed'].includes(value.mode)||!Array.isArray(value.groups)||value.groups.length>100)throw new Error('展示方式或分组不正确。');
  if(value.mode==='gallery'&&value.groups.length)throw new Error('全部图片模式无需分组。');
  const kinds=['single','album','iterations'];
  const groupIds=new Set();
  const groups=value.groups.map(group=>{
    const kind=value.mode==='mixed'?(group&&kinds.includes(group.kind)?group.kind:null):value.mode==='iterations'?'iterations':'album';
    if(value.mode==='mixed'&&!kind)throw new Error('混排分组需要 single、album 或 iterations 类型。');
    if(!group||typeof group.title!=='string'||group.title.length>100||!Array.isArray(group.workIds)||!group.workIds.length||group.workIds.length>200||new Set(group.workIds).size!==group.workIds.length)throw new Error('请为每个分组填写标题和不重复的图片编号。');
    if(kind==='single'&&group.workIds.length!==1)throw new Error('单张分组只放一张图片。');
    const id=group.id||randomUUID();
    if(typeof id!=='string'||!/^[a-z0-9-]{1,64}$/.test(id)||groupIds.has(id))throw new Error('分组编号不正确或重复。');
    groupIds.add(id);
    const seen=new Set();
    group.workIds.forEach((id,index)=>{
      const work=works.get(id);
      if(!work||work.trashedAt)throw new Error('分组中包含不存在或已移入回收站的图片。');
      if(kind==='iterations'&&index>0&&!seen.has(work.sourceId))throw new Error('迭代分组必须来自真实修改关系，并将来源图片排在新版本之前。');
      seen.add(id);
    });
    return {id,title:group.title.trim(),workIds:group.workIds,...(value.mode==='mixed'?{kind}:{})};
  });
  return {mode:value.mode,groups,updatedAt:new Date().toISOString()};
}
