import type {Work} from './api';

export function workTime(value:string|undefined):string{
  const date=value?new Date(value):null;
  return date&&Number.isFinite(date.getTime())?new Intl.DateTimeFormat('zh-CN',{dateStyle:'medium',timeStyle:'short'}).format(date):'未记录';
}

export function originalFilename(work:Work):string{
  if(work.origin?.path)return work.origin.path.split(/[\\/]/).pop()||'未记录';
  try{
    const name=new URL(work.origin?.url||'').pathname.split('/').pop();
    if(name){try{return decodeURIComponent(name);}catch{return name;}}
  }catch{/* Legacy imports may have no source URL. */}
  return '未记录';
}

export function workFacts(work:Work):{label:string;value:string}[]{
  const resolution={label:'分辨率',value:`${work.width} × ${work.height}`};
  if(work.mode==='import')return [resolution,{label:'原始文件名',value:originalFilename(work)}];
  return [
    {label:'模型',value:work.model||'未记录'},
    {label:'画幅',value:work.ratio||'未记录'},
    resolution,
    {label:'耗时',value:typeof work.elapsedSeconds==='number'&&Number.isFinite(work.elapsedSeconds)&&work.elapsedSeconds>=0?`${work.elapsedSeconds} 秒`:'未记录'},
    {label:'费用',value:typeof work.costUsd==='number'&&Number.isFinite(work.costUsd)?`$${work.costUsd.toFixed(4)}`:'未记录'},
  ];
}
